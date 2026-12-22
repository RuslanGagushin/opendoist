//! Notifications on macOS with a click and the buttons Done and Snooze, which the notification
//! plugin does not have.
use std::ptr::NonNull;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{mpsc, OnceLock};
use std::time::Duration;

use block2::{DynBlock, RcBlock};
use objc2::rc::Retained;
use objc2::runtime::{AnyObject, Bool, NSObject, ProtocolObject};
use objc2::{define_class, msg_send, AnyThread, DefinedClass};
use objc2_foundation::{
    ns_string, NSArray, NSDate, NSDateFormatter, NSDateFormatterStyle, NSDictionary, NSError, NSObjectProtocol, NSSet, NSString,
};
use objc2_user_notifications::{
    UNAuthorizationOptions, UNAuthorizationStatus, UNMutableNotificationContent, UNNotification, UNNotificationAction, UNNotificationActionOptions,
    UNNotificationCategory, UNNotificationCategoryOptions, UNNotificationDefaultActionIdentifier,
    UNNotificationPresentationOptions, UNNotificationRequest, UNNotificationResponse, UNNotificationSettings, UNNotificationSound,
    UNUserNotificationCenter, UNUserNotificationCenterDelegate,
};
use opendoist_core::reminders::{Reminder, SNOOZE};
use tauri::AppHandle;

use crate::notify;

/// macOS answers for an app only, not for a program started outside of one (npm run tauri dev).
fn in_bundle() -> bool {
    static ANSWER: OnceLock<bool> = OnceLock::new();
    *ANSWER.get_or_init(|| std::env::current_exe().is_ok_and(|exe| exe.to_string_lossy().contains(".app/Contents/MacOS/")))
}

/// Set when macOS would not let this build notify (it may refuse one without a Developer ID).
static REFUSED: AtomicBool = AtomicBool::new(false);

define_class!(
    // SAFETY: NSObject has no rules for its subclasses, and this one does not implement Drop.
    #[unsafe(super(NSObject))]
    #[ivars = AppHandle]
    struct Delegate;

    unsafe impl NSObjectProtocol for Delegate {}

    unsafe impl UNUserNotificationCenterDelegate for Delegate {
        /// Shown with the app in front, too.
        #[unsafe(method(userNotificationCenter:willPresentNotification:withCompletionHandler:))]
        fn will_present(&self, _: &UNUserNotificationCenter, _: &UNNotification, done: &DynBlock<dyn Fn(UNNotificationPresentationOptions)>) {
            done.call((UNNotificationPresentationOptions::Banner
                | UNNotificationPresentationOptions::List
                | UNNotificationPresentationOptions::Sound,));
        }

        #[unsafe(method(userNotificationCenter:didReceiveNotificationResponse:withCompletionHandler:))]
        fn did_receive(&self, _: &UNUserNotificationCenter, response: &UNNotificationResponse, done: &DynBlock<dyn Fn()>) {
            let info = response.notification().request().content().userInfo();
            let reminder = info
                .objectForKey(ns_string!("reminder"))
                .and_then(|r| r.downcast::<NSString>().ok())
                .and_then(|r| serde_json::from_str::<Reminder>(&r.to_string()).ok());
            if let Some(mut r) = reminder {
                let action = response.actionIdentifier().to_string();
                // SAFETY: a constant of the framework.
                if action == unsafe { UNNotificationDefaultActionIdentifier }.to_string() {
                    notify::open(self.ivars(), &r);
                } else if action == "done" {
                    notify::done(self.ivars(), &r);
                } else if action == "snooze" {
                    let time = NSDate::dateWithTimeIntervalSinceNow(SNOOZE as f64 / 1000.0);
                    r.time = NSDateFormatter::localizedStringFromDate_dateStyle_timeStyle(
                        &time,
                        NSDateFormatterStyle::NoStyle,
                        NSDateFormatterStyle::ShortStyle,
                    )
                    .to_string();
                    notify::snooze(self.ivars(), &r);
                }
            }
            done.call(());
        }
    }
);

pub fn init(app: &AppHandle) {
    if !in_bundle() {
        return;
    }
    let delegate = Delegate::alloc().set_ivars(app.clone());
    // SAFETY: NSObject's init.
    let delegate: Retained<Delegate> = unsafe { msg_send![super(delegate), init] };
    let center = UNUserNotificationCenter::currentNotificationCenter();
    center.setDelegate(Some(ProtocolObject::from_ref(&*delegate)));
    std::mem::forget(delegate); // the centre does not keep it

    let button = |id: &str, title: &str| {
        UNNotificationAction::actionWithIdentifier_title_options(
            &NSString::from_str(id),
            &NSString::from_str(title),
            UNNotificationActionOptions::empty(),
        )
    };
    let category = UNNotificationCategory::categoryWithIdentifier_actions_intentIdentifiers_options(
        ns_string!("reminder"),
        &NSArray::from_retained_slice(&[button("done", "Done"), button("snooze", "Snooze 10 min")]),
        &NSArray::new(),
        UNNotificationCategoryOptions::empty(),
    );
    center.setNotificationCategories(&NSSet::from_retained_slice(&[category]));
}

/// Asks to notify; macOS shows the question once. Called when there is something to remind of.
pub fn ask() {
    if !in_bundle() {
        return;
    }
    let answered = RcBlock::new(|_granted: Bool, error: *mut NSError| {
        // A plain "no" by the user is not an error and is respected: nothing is shown then.
        // SAFETY: null or an error that lives through this call.
        if let Some(error) = unsafe { error.as_ref() } {
            eprintln!("No notifications: {}", error.localizedDescription());
            REFUSED.store(true, Ordering::Relaxed);
        }
    });
    UNUserNotificationCenter::currentNotificationCenter().requestAuthorizationWithOptions_completionHandler(
        UNAuthorizationOptions::Alert | UNAuthorizationOptions::Sound,
        &answered,
    );
}

/// False when it cannot be shown this way and the plugin should do it.
pub fn show(r: &Reminder, body: &str) -> bool {
    if !in_bundle() || REFUSED.load(Ordering::Relaxed) {
        return false;
    }
    let Ok(json) = serde_json::to_string(r) else { return false };
    let content = UNMutableNotificationContent::new();
    content.setTitle(&NSString::from_str(&r.title));
    content.setBody(&NSString::from_str(body));
    content.setSound(Some(&UNNotificationSound::defaultSound()));
    content.setCategoryIdentifier(ns_string!("reminder"));
    let info = NSDictionary::from_slices(&[ns_string!("reminder")], &[&*NSString::from_str(&json)]);
    // SAFETY: a dictionary of strings, which is a property list, as the content requires.
    unsafe { content.setUserInfo(&Retained::cast_unchecked::<NSDictionary<AnyObject, AnyObject>>(info)) };
    let id = NSString::from_str(&format!("{}@{}", r.id, r.fire_at));
    let request = UNNotificationRequest::requestWithIdentifier_content_trigger(&id, &content, None);
    UNUserNotificationCenter::currentNotificationCenter().addNotificationRequest_withCompletionHandler(&request, None);
    true
}

/// Whether macOS shows our notifications: "granted", "denied" or "prompt", not asked yet.
/// Waits for its answer, so not for the main thread.
pub fn status() -> &'static str {
    if !in_bundle() {
        return "granted"; // the plugin shows them
    }
    let (tell, answer) = mpsc::channel();
    let answered = RcBlock::new(move |settings: NonNull<UNNotificationSettings>| {
        // SAFETY: macOS hands over settings that live through this call.
        let _ = tell.send(unsafe { settings.as_ref() }.authorizationStatus());
    });
    UNUserNotificationCenter::currentNotificationCenter().getNotificationSettingsWithCompletionHandler(&answered);
    match answer.recv_timeout(Duration::from_secs(2)) {
        Ok(UNAuthorizationStatus::Denied) => "denied",
        Ok(UNAuthorizationStatus::NotDetermined) => "prompt",
        _ => "granted", // no answer is no reason to alarm
    }
}
