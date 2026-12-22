//! Which reminders are due. The page sends those of the coming days; each is shown once when its
//! time comes, even with the window hidden. One missed while the computer slept is shown on wake
//! if it is less than six hours late. Times are milliseconds since 1970, as in the page.
use std::collections::{HashMap, HashSet};

use serde::{Deserialize, Serialize};

const LATE_LIMIT: i64 = 6 * 3_600_000;
const SNOOZE: i64 = 10 * 60_000;

#[derive(Clone, Debug, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Reminder {
    pub id: String,
    pub task_id: String,
    pub title: String,
    pub fire_at: i64,
    /// The date of the repeating task's occurrence this reminder is about.
    pub occurrence: Option<String>,
    /// `fire_at` as the page writes a time, in the user's own format.
    #[serde(default)]
    pub time: String,
}

impl Reminder {
    fn key(&self) -> (String, i64) {
        (self.id.clone(), self.fire_at)
    }
}

#[derive(Default)]
pub struct Queue {
    list: Vec<Reminder>,
    active: HashSet<String>,
    snoozed: HashMap<String, Reminder>,
    /// Shown once, even when the list is sent again.
    shown: HashSet<(String, i64)>,
}

impl Queue {
    /// Replaces the list. A reminder already due counts only if it was on the list before its
    /// time: one that comes due between two checks is still shown, one that was past when first
    /// seen (at start, or set for an earlier time) is not. Snoozed ones stay while in `active`.
    pub fn set(&mut self, items: Vec<Reminder>, active: Vec<String>, now: i64) {
        self.active = active.into_iter().collect();
        self.snoozed.retain(|id, _| self.active.contains(id));
        let known: HashSet<_> = self.list.iter().map(Reminder::key).collect();
        self.list = items;
        self.list.retain(|r| r.fire_at >= now || known.contains(&r.key()));
    }

    /// The reminders to show now.
    pub fn due(&mut self, now: i64) -> Vec<Reminder> {
        let in_time = |fire_at: i64| now - fire_at < LATE_LIMIT;
        self.shown.retain(|(_, fire_at)| in_time(*fire_at));
        let (ready, waiting) = std::mem::take(&mut self.snoozed).into_iter().partition(|(_, r)| r.fire_at <= now);
        self.snoozed = waiting;
        let ready: HashMap<String, Reminder> = ready;
        let mut due: Vec<_> = ready.into_values().filter(|r| in_time(r.fire_at)).collect();
        for r in &self.list {
            if r.fire_at <= now && in_time(r.fire_at) && self.shown.insert(r.key()) {
                due.push(r.clone());
            }
        }
        due
    }

    /// Shows the reminder again in ten minutes, if its task still wants it.
    pub fn snooze(&mut self, r: &Reminder, now: i64) {
        if self.active.contains(&r.id) {
            self.snoozed.insert(r.id.clone(), Reminder { fire_at: now + SNOOZE, ..r.clone() });
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(fire_at: i64) -> Reminder {
        Reminder { id: format!("r{fire_at}"), task_id: "t".into(), title: "Call".into(), fire_at, occurrence: None, time: String::new() }
    }
    fn set(q: &mut Queue, times: &[i64], now: i64) {
        q.set(times.iter().map(|t| at(*t)).collect(), times.iter().map(|t| format!("r{t}")).collect(), now);
    }

    // The same cases as for Electron in tests/contract/desktop.test.ts.
    #[test]
    fn due_between_two_checks_is_shown_once_even_when_the_list_changes_first() {
        let mut q = Queue::default();
        set(&mut q, &[500, 2000, 3000], 1000); // 500 was already past when first seen
        assert_eq!(q.due(1000), []);
        set(&mut q, &[2000, 3000], 2500);
        assert_eq!(q.due(2500), [at(2000)]);
        set(&mut q, &[2000, 3000], 2500);
        assert_eq!(q.due(2500), []);
        set(&mut q, &[], 3500); // completed or moved meanwhile: no longer wanted
        assert_eq!(q.due(3500), []);
    }

    #[test]
    fn snoozes_survive_list_replacement_and_cancel_on_removal() {
        let mut q = Queue::default();
        set(&mut q, &[1000], 1000);
        assert_eq!(q.due(1000).len(), 1);
        q.snooze(&at(1000), 1000);
        q.set(vec![], vec!["r1000".into()], 1000);
        assert_eq!(q.due(600_999), []);
        let again = q.due(601_000);
        assert_eq!(again.len(), 1);
        assert_eq!(q.due(601_000), []);
        q.snooze(&again[0], 601_000);
        q.set(vec![], vec![], 601_000);
        assert_eq!(q.due(1_201_000), []);
        q.snooze(&again[0], 1_201_000); // its task is done
        assert_eq!(q.due(1_801_000), []);
    }

    #[test]
    fn shown_after_sleep_only_when_less_than_six_hours_late() {
        let mut q = Queue::default();
        set(&mut q, &[1000, 5000], 0);
        assert_eq!(q.due(1000 + LATE_LIMIT), [at(5000)]);
        q.due(5000 + LATE_LIMIT);
        assert!(q.shown.is_empty());
    }
}
