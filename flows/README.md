# Flows

Last reviewed: December 2026

Three Power Automate cloud flows put the safety work into Teams and Outlook. Each one calls
the guard code in `src/` (through a custom connector or an Azure Function in front of it)
before it sends anything. The flows are designed, not exported: there is no flow definition
JSON in this repo, because an exported flow carries environment-specific connection
references. Build them from the steps below in your environment.

## 1. Manager alert (Teams)

**Trigger:** a safety event row is created or its branch changes (Dataverse, "When a row is
added, modified or deleted", filtered to the branch column).

1. If the branch is not `stop`, `escalate` or `permit-first`, end. (`shouldAlertManager`)
2. Look up the site's manager address from the site table.
3. Call `buildManagerAlert` with the event **summary only**: the fields in
   `MANAGER_CARD_FIELDS`. Do not pass the photo, the photo analysis, the description, the
   reporter or contact details. If the flow does, the guard throws, the alert is held and the
   failure is logged. It is never sent in a degraded form.
4. The guard checks the recipient against the outbound allow-list (contoso.com only).
5. Post the returned card with "Post card in a chat or channel" (Teams), as the flow bot.
6. When the manager selects **Acknowledge** (`Action.Execute`, verb `fsc.acknowledge`), write
   the acknowledgement time and the manager's id to the event.
7. If nobody acknowledges a `stop` or `permit-first` alert within your escalation time, alert
   the next person in the site's escalation list through the same guard.

The card template is `cards/manager-alert.json`. `src/cards.js` builds the same card in code
and is what the tests check. Scenario `examples/e2e/03-manager-card-with-photo.json` shows a
flow trying to add the photo and the reporter's name, and the guard refusing.

For the emergency path (`stop`), the record is not created from the reporter's words. The
flow receives the site and channel only, logs an emergency alert id (EMG-...), and posts the
card with "Possible emergency described" and no details.

## 2. Duplicate check

**Trigger:** a safety event row is created.

1. Read open events at the same site from the last 48 hours.
2. Call `findDuplicateCandidates` with the new event and those events.
3. For each candidate, create a row in the duplicate suggestion table with the score and the
   reasons. Status: pending.
4. Notify the safety team's channel that a possible duplicate is waiting. Metadata only.
5. A person decides in the register app. Their decision calls `recordMergeDecision`, which
   refuses any decider that is not a person and returns a link. Both records are kept.

Nothing in this flow changes either event. Never auto-merge.

## 3. Weekly safety digest (Outlook)

**Trigger:** recurrence, Monday 07:00 site time.

1. Read the previous week's events and pending duplicate suggestions.
2. Optionally ask a model for a short narrative paragraph from the counted totals only (not
   free text).
3. Call `buildWeeklyDigest`. It checks the recipients against the outbound allow-list first
   and blocks the whole send if any is external. It counts the tables from the register and
   drops the narrative whole if it contains personal data, an all-clear, a link, or an event
   or procedure id that does not exist.
4. Send with "Send an email (V2)" from the safety team's shared mailbox to the returned `to`.
5. If the guard returned issues, post them to the safety team's channel.

Scenarios `04-digest-external-recipient.json` and `05-digest-draft-leak.json` cover the two
failures.

## Data loss prevention

Put the three flows in a Power Platform environment with a data policy that keeps Dataverse,
Teams, Office 365 Outlook and your custom connector in the business group and blocks other
connectors. The guards are the code-level control; the data policy is the platform one. Verify
connector names and policy options in your tenant.
