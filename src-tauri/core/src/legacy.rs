//! What the app kept in the page's localStorage before Tauri: under Electron in its own profile,
//! under Capacitor in the WebView this app still uses, there for another address. Chromium keeps
//! localStorage in a LevelDB folder.
use std::collections::BTreeMap;
use std::path::Path;
use std::{env, fs, io, process};

use rusty_leveldb::{LdbIterator, Options, DB};

/// The app's own entries (`ot.…`) saved for `origin`, from a copy of `folder`: the original may be
/// in use, and stays as it is.
pub fn local_storage(folder: &Path, origin: &str) -> io::Result<BTreeMap<String, String>> {
    let copy = env::temp_dir().join(format!("opendoist-import-{}", process::id()));
    let result = copy_files(folder, &copy).and_then(|()| read(&copy, origin));
    let _ = fs::remove_dir_all(&copy);
    result
}

fn copy_files(from: &Path, to: &Path) -> io::Result<()> {
    fs::create_dir_all(to)?;
    for entry in fs::read_dir(from)? {
        let entry = entry?;
        if entry.file_type()?.is_file() && entry.file_name() != "LOCK" {
            fs::copy(entry.path(), to.join(entry.file_name()))?;
        }
    }
    Ok(())
}

fn read(folder: &Path, origin: &str) -> io::Result<BTreeMap<String, String>> {
    let options = Options { create_if_missing: false, ..Options::default() };
    let mut db = DB::open(folder, options).map_err(io::Error::other)?;
    let mut entries = db.new_iter().map_err(io::Error::other)?;
    let prefix = [b"_", origin.as_bytes(), b"\0"].concat();
    let mut found = BTreeMap::new();
    while let Some((key, value)) = entries.next() {
        let name = key.strip_prefix(prefix.as_slice()).and_then(text);
        if let (Some(name), Some(value)) = (name, text(&value)) {
            // The copy of the server's lists comes again from the server.
            if name.starts_with("ot.") && name != "ot.cache" {
                found.insert(name, value);
            }
        }
    }
    Ok(found)
}

/// Chromium's form of a string: a byte that tells the encoding, then UTF-16 or Latin-1.
fn text(bytes: &[u8]) -> Option<String> {
    match bytes.split_first()? {
        (0, utf16) => {
            let units: Vec<u16> = utf16.chunks_exact(2).map(|b| u16::from_le_bytes([b[0], b[1]])).collect();
            String::from_utf16(&units).ok()
        }
        (1, latin1) => Some(latin1.iter().map(|b| char::from(*b)).collect()),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_apps_entries_of_one_origin_and_leaves_the_original() {
        // A real profile's own folder can be given instead, to check against Chromium itself.
        if let Some(folder) = env::var_os("OPENDOIST_LEVELDB") {
            println!("{:#?}", local_storage(Path::new(&folder), "file://").unwrap());
        }
        let folder = env::temp_dir().join(format!("opendoist-legacy-test-{}", process::id()));
        let _ = fs::remove_dir_all(&folder);
        let utf16 = |s: &str| [vec![0], s.encode_utf16().flat_map(u16::to_le_bytes).collect()].concat();
        let mut db = DB::open(&folder, Options::default()).unwrap();
        let mut put = |key: &[u8], value: &[u8]| db.put(key, value).unwrap();
        put(b"VERSION", b"1");
        put(b"_file://\0\x01ot.device", b"\x01\"old\"");
        put(b"_file://\0\x01ot.device", b"\x01\"caf\xe9\"");
        put(b"_file://\0\x01ot.outbox", &utf16("Купить 🍞"));
        put(b"_file://\0\x01ot.cache", b"\x01big");
        put(b"_file://\0\x01other", b"\x01no");
        put(b"_https://localhost\0\x01ot.device", b"\x01phone");
        db.delete(b"_file://\0\x01ot.gone").unwrap();
        db.close().unwrap();
        let expected = [("ot.device", "\"café\""), ("ot.outbox", "Купить 🍞")].map(|(k, v)| (k.into(), v.into()));
        // Twice: the first reading changed nothing.
        for _ in 0..2 {
            assert_eq!(local_storage(&folder, "file://").unwrap(), expected.clone().into());
        }
        assert_eq!(local_storage(&folder, "https://localhost").unwrap()["ot.device"], "phone");
        fs::remove_dir_all(&folder).unwrap();
        assert!(local_storage(&folder, "file://").is_err());
        assert!(!folder.exists());
    }
}
