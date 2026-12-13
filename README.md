# Siebel Batch Orchestrator Business Service

A server-side wrapper business service that runs **several business service methods in one call**,
lets the **output of one step feed the input of a later step**, and can **skip steps based on conditions**.

## Why

Every `InvokeMethod` from the browser to a server business service is a network round trip.
Three dependent calls cost three round trips, and the browser waits between them.

```
BEFORE   Browser ──► BS 1 ──► Browser ──► BS 2 ──► Browser ──► BS 3 ──► Browser     (3 round trips)

AFTER    Browser ──► Wrapper ──► BS 1 ─┐
                        │              ├─► BS 2 ─┐
                        │              │         ├─► BS 3
                        ◄──────── one combined response ◄───┘                       (1 round trip)
```

The wrapper runs on the Siebel server, so the calls between the steps are in-process and cheap.

## Files

| File | Purpose |
|---|---|
| `BatchOrchestratorBS.js` | **The wrapper.** Business service `XX Batch Orchestrator`, method `ExecuteBatch`. Server script. |
| `BatchOrchestrator_ServerExamples.js` | Test service, 9 runnable examples (chaining, `$MergeOutput`, child PS, errors, conditions) plus reusable helpers. |
| `conditionsExample.js` | Test service, 18 condition checks (numbered cases 1 to 15, some with variants) in one batch, each marked PASS / FAIL. Self-checking. |
| `BatchOrchestrator_BrowserExamples.js` | Classic Browser Script examples (applet button, smoke test, optional steps). |
| `BatchClient.js` | Open UI helper module: build steps and conditions, make the one async call. |
| `AccountSummaryPM.js`, `AccountSummaryPR.js` | Open UI example split into Presentation Model and Physical Renderer. Uses `BatchClient.js`. |
| `AccountSummaryPR_Simple.js` | Same example in one PR file, no PM and no shared module. |
| `Condition_Empty_Parameters.xlsx` | Reference: what happens when each condition parameter is empty, and an operator-by-empty-value matrix. |
| `README.md` | This document. |

## Setup

1. **Wrapper.** In Siebel Tools, create a business service named `XX Batch Orchestrator`. Add a server
   script, paste `BatchOrchestratorBS.js`, and compile. If you use another name, also change `SELF_NAME`
   in the wrapper and `BATCH_BS` in the example files.
2. **Configure the safety settings** at the top of the wrapper (see [Safety limits](#safety-limits)):
   `ALLOWED`, `SELF_NAME`, `MAX_STEPS`.
3. **Make it callable from the browser.** The wrapper is a *server* script service. The
   `ClientBusinessService` application user property registers *Browser Script* business services,
   which is a different thing and is **not** needed here. Calling a server-only service from Open UI
   (`SiebelApp.S_App.GetService(...).InvokeMethod`) or Browser Script goes to the server without that
   registration. Some Siebel versions and security setups restrict which server services the client
   may call (Administration - Application > Business Service Access or similar). If a call is refused,
   look there. Behaviour and screen names vary by version, so verify in your environment.
4. **Test it** (see [Testing checklist](#testing-checklist)).

## Input structure

```
Inputs
 ├─ StopOnError  = "Y" | "N"       batch default: Y (stop at first failed step)
 ├─ RaiseError   = "Y" | "N"       default N; Y raises an error to the caller if any step failed
 ├─ ReturnOutput = "Y" | "N"       default Y; N = leave step outputs out of the response
 ├─ <any other property>           batch parameters, readable as ${Input.Name}
 └─ [Step]                         one per call, executed in order (see MAX_STEPS)
     ├─ Name        = "GetAcct"    unique alias; defaults to Step1, Step2, ...
     ├─ Service     = "XX Account Service"
     ├─ Method      = "GetAccount"
     ├─ StopOnError = "Y" | "N"    optional per-step override of the batch setting
     ├─ ReturnOutput = "Y" | "N"   optional per-step override of the batch setting
     ├─ ConditionLogic = "AND" | "OR"   how the Condition children combine (default AND)
     ├─ [Condition]  (0..n)        step runs only if true, otherwise it is "Skipped"
     │    └─ Left, Operator, Right, Type, IgnoreCase
     └─ [Inputs]                   the input property set for that method
         ├─ <prop> = <value>
         ├─ <prop> = "${GetAcct.AccountId}"
         ├─ $MergeOutput = "GetAcct"
         └─ [any child PS]         passed through as a child of the method's input
```

### References

| Syntax | Meaning |
|---|---|
| `${Step.Prop}` | Value of property `Prop` in the output of step `Step`. Can appear anywhere inside a value. |
| `"Hello ${S1.Name}, order ${S1.Id}"` | Several references embedded in one string. |
| `$MergeOutput = "Step"` | Copy **all** properties and children of that step's output into this input. |
| `${Input.Prop}` | Property `Prop` set on the batch call itself (batch-level parameter). `Input` is a reserved step name. |

Rules:

- A step can only reference steps that ran **earlier** in the list.
- Step names must not contain a dot (the reference is split at the first dot), and must not be `Input`.
- Property names may contain spaces and dots, for example `${S1.Order Id}`.
- A reference to a property that does not exist resolves to an empty string.
- A reference to an unknown or not-yet-run step makes the step fail with a clear message.
- There is no escape for a literal `${`. Avoid that sequence in real data values.
- References also work inside child property sets of `Inputs`.

## Output structure

```
Outputs
 ├─ Status       = "Success" | "Error"
 ├─ FailedStep   = name of the first failed step (only on Error)
 ├─ ErrorMessage = its error text (only on Error)
 └─ [StepResult]                    one per step
     ├─ Name, Service, Method
     ├─ Status        = "Success" | "Error" | "Skipped"
     ├─ ErrorMessage  (only on Error)
     ├─ SkipReason    ("Condition not met", only when skipped by a condition)
     ├─ OutputOmitted ("Y" when ReturnOutput = "N" removed the Output child)
     └─ [Output]                    exactly what the called method returned
```

If the request is rejected before any step runs (too many steps), the response has `Status = Error` and
`ErrorMessage`, and no `StepResult` children.

## Conditions (run a step only if...)

Add one or more `Condition` children to a step. If the condition is false the step is **not run**,
gets `Status = Skipped` with `SkipReason = Condition not met`, and the batch carries on
(a skipped step is not a failure).

```
[Step] Name="Notify" ...
   ├─ [Condition] Left="${Check.Status}" Operator="==" Right="Active"
   ├─ [Condition] Left="${Check.Credit}" Operator=">"  Right="1000"
   └─ [Inputs] ...
```

| Property | Meaning |
|---|---|
| `Left`, `Right` | A literal, or a reference: `${Step.Prop}` (earlier step output) or `${Input.Prop}` (batch parameter). |
| `Operator` | `==` `!=` `<` `<=` `>` `>=` (or `EQ NE LT LE GT GE`, handy in XML where `<` must be escaped), `CONTAINS`, `STARTSWITH`, `ISNULL`, `NOTNULL`. |
| `Type` | `Auto` (default): numeric compare if **both** sides are numbers, otherwise text. `Number`: numeric, the step errors if a side is not numeric. `String`: always text. |
| `IgnoreCase` | `Y` = case-insensitive text comparison, `CONTAINS` and `STARTSWITH` included. |
| step `ConditionLogic` | `AND` (default): all conditions true. `OR`: at least one true. |

Notes:

- **Null** means an empty value or a property that does not exist. `ISNULL` and `NOTNULL` only use `Left`.
- **Numbers** are plain numbers (`-12.5`). Values like `1,234.50` or `1.234,50` are not recognised as numbers:
  under `Auto` they are compared as text, under `Number` the step errors.
- **Text compare** is case-sensitive unless `IgnoreCase = "Y"`, and is alphabetical, so `"9" > "10"` as text.
  If a value might be empty, add a `NOTNULL` condition first, because `""` compared with a number is a text compare.
- **Dates** are compared as text, which only works for ISO-style dates (`2026-12-31`).
- **Skipped steps and references.** A step skipped by a condition gets an empty output, so a later
  `${Step.Prop}` to it resolves to an empty string. Test it with `ISNULL` or `NOTNULL` if that matters.
- **Skipped because of an earlier failure** (stop-on-error) is different: those steps do not run and have no output,
  so referencing them fails the step.
- A **blank `Operator`**, an unknown operator, or `Type = Number` with a non-numeric value makes that step `Error`
  (normal stop-on-error rules apply). A step with no `Condition` children always runs.
- You cannot mix AND and OR on one step, for example `(A AND B) OR C`. Use two steps, or put that logic
  in the business service the step calls.

More examples: `conditionsExample.js`. Empty-value behaviour in full: `Condition_Empty_Parameters.xlsx`.

Builder helpers: `AddCondition(...)` (server examples and `conditionsExample.js`) and
`BatchClient.addCondition(step, left, op, right, type)` (Open UI). Add conditions before the step goes into the batch.

## Returning less data (`ReturnOutput`)

Every step output is normally copied into the response. When a step's output is only needed by a later step,
set `ReturnOutput = "N"` on it. The output is still kept on the server for `${Step.Prop}` and `$MergeOutput`,
but it is left out of the response, which is smaller and faster over the network.

```
[Step] Name="GetAcct" ReturnOutput="N" ...      <- only feeds the next step
[Step] Name="CreateAct" ...                     <- its output is returned as usual
```

- Set it on the batch call to apply to all steps, then override single steps with `ReturnOutput = "Y"`.
- The step result then has `OutputOmitted = "Y"` and no `Output` child. `GetStepOutput` / `getStepOutput` return `null` for it.
- In code: `step.SetProperty("ReturnOutput", "N");` before adding the step to the batch.

## Safety limits

Set these at the top of `BatchOrchestratorBS.js`.

| Setting | Default | Purpose |
|---|---|---|
| `ALLOWED` | `{}` (any service) | Allow-list of services a step may call. **Fill this in for production**, otherwise any caller can invoke any service by name through the wrapper. Example: `{"XX Account Service": 1, "XX Contact Service": 1}`. |
| `SELF_NAME` | `"XX Batch Orchestrator"` | Must equal this service's name. A step that calls it fails with "may not call the batch wrapper itself". |
| `MAX_STEPS` | `20` | Maximum steps per call. More than this and the whole request is rejected, nothing runs. `0` = no limit. |

A re-entry guard (`gDepth`) also rejects a nested `ExecuteBatch` that reaches the same service instance
(for example, a step calls another service that calls the wrapper): "Nested batch calls are not allowed."
This is best effort. It is released in a `finally` block, so a failed batch does not leave it set.

## Error handling

| Setting | Behaviour |
|---|---|
| default (`StopOnError` not set, or `Y`) | First failed step stops the batch. Remaining steps are `Skipped`. |
| step has `StopOnError = "N"` | That step's failure is recorded, and the batch continues. |
| batch `StopOnError = "N"` | Every failure is recorded, and the batch continues (a step can still set `Y`). |
| `RaiseError = "Y"` | After the batch, a failure is raised with `RaiseErrorText`, so `InvokeMethod` fails for the caller (use try/catch in scripts). |

Failures are also visible in the response: check `Status`, `FailedStep`, and `ErrorMessage`.

## Calling it

### Server script

```js
var steps = new Array();
steps[0] = NewStep("S1", "Workflow Utilities", "Echo", {"Greeting": "Hello", "Name": "Siebel"}, null, null);
steps[1] = NewStep("S2", "Workflow Utilities", "Echo", {"Message": "${S1.Greeting}, ${S1.Name}!"}, null, null);
var out = RunBatch(steps, null);
// out.GetProperty("Status") == "Success"
// GetStepOutput(out, "S2").GetProperty("Message") == "Hello, Siebel!"
```

### Open UI (Physical Renderer / Presentation Model)

The call is asynchronous, the result comes in a callback. `BatchClient.js` wraps this:

```js
var steps = [
  BatchClient.newStep("GetAcct", "XX Account Service", "GetAccount", { "AccountId": id }),
  BatchClient.newStep("GetContacts", "XX Contact Service", "GetContacts", { "AccountId": "${GetAcct.AccountId}" })
];
BatchClient.run(steps, { "StopOnError": "Y" }, function (result) {
  if (result.GetProperty("Status") !== "Success") { /* result.GetProperty("FailedStep") ... */ }
}, function () { /* call failed */ }, this);
```

- Use `AccountSummaryPM.js` + `AccountSummaryPR.js` when several applets share the call, or `AccountSummaryPR_Simple.js` for one button on one applet.
- Register the files in Manifest Administration under the applet's UI Object entry.
- The response is usually wrapped in a `ResultSet` child. `BatchClient` unwraps it, but confirm in your version by logging the raw response once.
- `records[sel]["Id"]` needs `Id` to be available in the applet (hidden column or control).

### Classic Browser Script

```js
var out = RunBatch(steps, {"StopOnError": "Y"});     // one network call, returns the output PS
if (out.GetProperty("Status") != "Success")
    theApplication().SWEAlert(out.GetProperty("FailedStep") + ": " + out.GetProperty("ErrorMessage"));
```

See `BatchOrchestrator_BrowserExamples.js`.

### Property set as XML (Simulator or inbound web service)

```xml
<?xml version="1.0" encoding="UTF-8"?>
<PropertySet StopOnError="Y" RaiseError="N" Mode="FULL">
  <PropertySet type="Step" Name="GetAcct" Service="XX Account Service" Method="GetAccount" ReturnOutput="N">
    <PropertySet type="Inputs" AccountNumber="1-ABC"/>
  </PropertySet>
  <PropertySet type="Step" Name="Notify" Service="XX Notify Service" Method="SendMail">
    <PropertySet type="Condition" Left="${GetAcct.AccountId}" Operator="NOTNULL"/>
    <PropertySet type="Condition" Left="${GetAcct.Credit}" Operator="LT" Right="500"/>
    <PropertySet type="Inputs" AccountId="${GetAcct.AccountId}"/>
  </PropertySet>
</PropertySet>
```

### From a workflow process

A Business Service step can call `XX Batch Orchestrator` / `ExecuteBatch` with a hierarchy as input.
Build the hierarchy in an earlier step (a small script service, for example the `NewStep` helpers),
store it in a process property of type *Hierarchy*, and pass that property as the step's input
argument (*Input Argument Type = Process Property*, with the hierarchy property selected). The response
comes back in an output hierarchy property.

## Examples

`BatchOrchestrator_ServerExamples.js` (run `RunExample` in the Simulator with `Example = 1..9`):

| # | Shows | Expected result |
|---|---|---|
| 1 | Chaining and embedded references | S2 `Message` = `Hello, Siebel!` |
| 2 | `$MergeOutput` | S2 output has props from S1 plus `Priority` |
| 3 | Child property sets with references inside | S2 output has child `ListOfItem` with `OrderId = 1-XYZ` |
| 4 | Continue after failure (`StopOnError = "N"`) | `Status = Error`, `FailedStep = S2`, S3 still `Success` |
| 5 | Default stop-on-error | S1 `Error`, S2 `Skipped` |
| 6 | `RaiseError = "Y"` | `InvokeMethod` fails, error is caught |
| 7 | Bad reference | S1 `Error`: step `Nope` is unknown or has not run yet |
| 8 | Real-world template (account, contacts, activity) | Placeholder services, adapt to yours |
| 9 | Conditions: `==`, `>`, `<`, `ISNULL`, `NOTNULL`, AND / OR, `${Input.Prop}` | Notify, Review, Vip run; Hold, Flag skipped |

`conditionsExample.js` (method `RunAll`) runs 18 condition checks in one batch and ends with
`Passed N, failed 0` when everything behaves as documented.

## Testing checklist

Run these in a **dev** environment before relying on the wrapper. The logic was tested against a mock of
property sets, not on a real Siebel server, so these are the checks that matter:

1. Compile the wrapper and the two test services without errors.
2. Simulator: `XX Batch Condition Examples` / `RunAll` shows `failed 0`.
3. Simulator: `XX Batch Orchestrator Examples` / `RunExample` with `Example = 1` to `9` returns the expected results above.
4. A step that calls `XX Batch Orchestrator` itself returns an `Error` ("may not call the batch wrapper itself").
5. A call with more than `MAX_STEPS` steps is rejected with "Too many steps" and runs nothing.
6. A step with `ReturnOutput = "N"` has no `Output` child, yet a later step still receives its values.
7. From the real UI (PR or Browser Script): one click produces **one** server request (check the browser network tab).
8. Fill in `ALLOWED`, then confirm a service not on the list is refused.

Points most likely to differ on a real server: `parseFloat`, `toUpperCase`, `for..in` over object literals,
and script-level variables (`gDepth`) being shared per service instance.

## Things to know

- **No transaction across steps.** Each business service commits on its own. If step 3 fails, steps 1
  and 2 are *not* rolled back. Design for that, for example by putting the risky step first.
- **Sequential only.** No loops, if/else branches, or parallel steps, and no mixing AND with OR in one step's
  conditions. For that, use a workflow or a dedicated business service.
- **Large outputs.** The response contains a copy of every step output unless `ReturnOutput = "N"`.
  Keep outputs lean, and omit the ones only needed for chaining.
- **Security.** Use `ALLOWED`. The wrapper runs steps with the logged-in user's access, same as a direct call,
  but the list stops callers from reaching services you did not intend.
- **Property set copies.** `AddChild` stores a copy, so build a property set completely before adding it.
- **Memory.** The scripts set property set variables to `null` when done, so keep that habit in your own callers.

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| `Service '...' is not allowed through the batch wrapper` | Service is not in the `ALLOWED` list. |
| `may not call the batch wrapper itself` | A step names the wrapper (`SELF_NAME`). Batches cannot be nested. |
| `Nested batch calls are not allowed` | A step called a service that called the wrapper again. |
| `Too many steps (N). The maximum is 20.` | More steps than `MAX_STEPS`. Split the batch or raise the limit. |
| `step 'X' is unknown or has not run yet` | Typo in the reference, or the step is later in the list. |
| Reference resolves to empty text | Property name in the output differs. Check the `Output` child of the previous step. |
| `getStepOutput` returns `null` | The step failed, was skipped, or had `ReturnOutput = "N"`. Check its `Status` and `OutputOmitted`. |
| `Duplicate or reserved step name` | Two steps share the same `Name`, or a step is named `Input`. |
| `Unknown condition operator ''` | A `Condition` has no `Operator`. |
| Browser script or PR cannot reach the service | Client access or Business Service Access is not set up for this service (see Setup step 3). |
| A step reports `Error` with only a generic message | Look at the Siebel log (`GetLastErrText` is appended to the message when available). |
