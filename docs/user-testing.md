# User testing

Three separate activities answer three different questions.

| Activity | Question | Evidence |
| --- | --- | --- |
| Scripted verification | Does a known route still work? | Repeatable actions and an independent outcome check |
| Agent exploration | What could be hard to find or easy to break? | A trace and hypotheses for investigation |
| Human study | What did these participants actually experience? | Consented observations, outcomes and participant feedback |

## Example study

Say your app answers questions about a document. Recruit people who would use such an app, including some who have never seen yours. Record prior experience. Start each attempt with a clean test account and a made-up itinerary on the desktop. Give the participant only the following brief.

> Your flight is tomorrow. Use this app to find your seat in the itinerary on the desktop. Close the app, open it again and show me where you would find that answer.

Avoid mentioning the attachment button, drag and drop or chat history. The moderator knows the ground truth. The participant and exploratory agent do not receive it.

### Before

- Agree on capture channels, purpose, retention, audience and withdrawal process. Default to task events and moderator notes. Offer optional app-window video. Keep microphone and desktop-wide recording off by default.
- Explain that the product is being evaluated. Show pause, stop and delete controls. A participant may decline recording and continue with notes if they agree.
- Prepare a clean workspace. Check for unrelated notifications, private accounts and visible credentials. Separate contact details from the participant ID.

### During

- Give the human exclusive control. Disable automated actions, unsolicited coaching and background replay. Capture only approved channels. If capture leaves the approved surface, pause it.
- Mark the start, first meaningful action, detours, errors, requests for help, completion and abandonment. Record any assistance and its timing. Never infer confusion solely from a pause.
- Ask “What did you expect to happen?” after an unexpected outcome. For timed comparisons, save these questions until the end.
- Verify the answer and the reopened conversation separately. A correct guess without the document is insufficient evidence of attachment handling.

### After

Ask what felt unclear, how confident they are that the answer came from the file, and how easy the task was on a 1–7 scale. Let them review or delete captured material. Retain only authorized evidence and expire associated derivatives with the session.

Report independent completion, assisted completion, failure and abandonment separately. Include denominators, device conditions, task time and assistance. Report blocked sessions separately. Small exploratory samples guide the next change and do not establish population-wide preferences.

## Independent agent exploration

Use a [blind test](blind-test.md) for this. When you can, give the message to an agent with no access to your code.

Use a fresh context with access only to the participant brief, visible observations and permitted actions. Deny repository access, prior traces, evaluator output, privileged setup commands and hidden UI state. Keep the answer key in a separate evaluator process. A coding agent that has already seen the implementation must label its own attempt as informed. If the host cannot isolate context, skip the first-time claim.

Vary one behavior at a time, such as keyboard-only navigation, interruption or rapid repeated clicks. Keep the task constant. Compare agent predictions with human observations and record missed problems and false alarms. Never pool agent runs into participant counts.

## Finding format

Each finding includes the task, build, environment, actor type, observed sequence, expected outcome and its source, evidence links, impact, reproduction count, uncertainty and retest status.

For example, if a participant drops a file twice, record both drops and the delay before feedback. Ask why they repeated the action. A delayed acknowledgment, a duplicate upload and an unclear label require different fixes. Check which actually occurred before filing a defect.
