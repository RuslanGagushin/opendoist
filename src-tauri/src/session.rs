//! The signed-in session, in a file encrypted for this Windows account. Not on macOS: the Keychain
//! ties its key to the app's signature, and builds signed ad hoc would lose it after every
//! update. There the page keeps using localStorage.
use serde::Serialize;
use tauri::AppHandle;

#[derive(Serialize)]
pub struct Stored {
    /// Whether sessions can be kept here at all.
    secure: bool,
    value: Option<String>,
}

#[tauri::command]
pub fn load_session(app: AppHandle) -> Stored {
    // Unreadable data is from another account or computer: sign in again.
    Stored { secure: cfg!(windows), value: imp::load(&app).unwrap_or(None) }
}

#[tauri::command]
pub fn save_session(app: AppHandle, value: Option<String>) -> Result<(), String> {
    imp::save(&app, value).map_err(|e| e.to_string())
}

#[cfg(not(windows))]
mod imp {
    use std::io::{ErrorKind, Result};
    use tauri::AppHandle;

    pub fn load(_: &AppHandle) -> Result<Option<String>> {
        Ok(None)
    }
    pub fn save(_: &AppHandle, _: Option<String>) -> Result<()> {
        Err(ErrorKind::Unsupported.into())
    }
}

/// The session the Electron version kept: encrypted with a key that Windows keeps for this account.
#[cfg(windows)]
pub fn electron_session(profile: &std::path::Path) -> std::io::Result<String> {
    use aes_gcm::{aead::Aead, Aes256Gcm, KeyInit, Nonce};
    use base64::{prelude::BASE64_STANDARD, Engine};
    use std::{fs, io::Error};

    let bad = || Error::from(std::io::ErrorKind::InvalidData);
    let sealed = fs::read(profile.join("session.bin"))?;
    let state: serde_json::Value = serde_json::from_slice(&fs::read(profile.join("Local State"))?)?;
    let key = BASE64_STANDARD.decode(state["os_crypt"]["encrypted_key"].as_str().ok_or_else(bad)?).map_err(Error::other)?;
    let key = imp::crypt(key.strip_prefix(b"DPAPI").ok_or_else(bad)?, false)?;
    // "v10", a nonce of 12 bytes, the text and its tag.
    let (nonce, text) = sealed.strip_prefix(b"v10").and_then(|s| s.split_at_checked(12)).ok_or_else(bad)?;
    let cipher = Aes256Gcm::new_from_slice(&key).map_err(|_| bad())?;
    let plain = cipher.decrypt(Nonce::from_slice(nonce), text).map_err(|_| bad())?;
    String::from_utf8(plain).map_err(Error::other)
}

#[cfg(windows)]
mod imp {
    use std::io::{Error, ErrorKind, Result};
    use std::path::PathBuf;
    use std::{fs, ptr, slice};

    use tauri::{AppHandle, Manager};
    use windows_sys::Win32::Foundation::LocalFree;
    use windows_sys::Win32::Security::Cryptography::{
        CryptProtectData, CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
    };

    fn file(app: &AppHandle) -> Result<PathBuf> {
        let dir = app.path().app_local_data_dir().map_err(Error::other)?;
        fs::create_dir_all(&dir)?;
        Ok(dir.join("session.bin"))
    }

    pub fn load(app: &AppHandle) -> Result<Option<String>> {
        let text = String::from_utf8(crypt(&fs::read(file(app)?)?, false)?);
        text.map(Some).map_err(Error::other)
    }

    pub fn save(app: &AppHandle, value: Option<String>) -> Result<()> {
        let file = file(app)?;
        let Some(value) = value else {
            return fs::remove_file(file).or_else(|e| if e.kind() == ErrorKind::NotFound { Ok(()) } else { Err(e) });
        };
        let next = file.with_extension("new");
        fs::write(&next, crypt(value.as_bytes(), true)?)?;
        fs::rename(next, file)
    }

    /// Encrypts or decrypts with the key Windows keeps for the signed-in user (DPAPI).
    pub fn crypt(data: &[u8], protect: bool) -> Result<Vec<u8>> {
        let input = CRYPT_INTEGER_BLOB { cbData: data.len() as u32, pbData: data.as_ptr().cast_mut() };
        let mut output = CRYPT_INTEGER_BLOB { cbData: 0, pbData: ptr::null_mut() };
        // SAFETY: `input` describes `data`, which outlives the call and is only read; on success
        // `output` is a buffer from LocalAlloc, copied and then freed once.
        unsafe {
            let ok = if protect {
                CryptProtectData(&input, ptr::null(), ptr::null(), ptr::null(), ptr::null(), CRYPTPROTECT_UI_FORBIDDEN, &mut output)
            } else {
                CryptUnprotectData(&input, ptr::null_mut(), ptr::null(), ptr::null(), ptr::null(), CRYPTPROTECT_UI_FORBIDDEN, &mut output)
            };
            if ok == 0 {
                return Err(Error::last_os_error());
            }
            let bytes = slice::from_raw_parts(output.pbData, output.cbData as usize).to_vec();
            LocalFree(output.pbData.cast());
            Ok(bytes)
        }
    }

    #[cfg(test)]
    mod tests {
        #[test]
        fn what_is_encrypted_comes_back_and_is_not_readable() {
            let secret = b"ot_secret";
            let sealed = super::crypt(secret, true).unwrap();
            assert!(!sealed.windows(secret.len()).any(|w| w == secret));
            assert_eq!(super::crypt(&sealed, false).unwrap(), secret);
            assert!(super::crypt(b"not ours", false).is_err());
        }
    }
}
