/*
 * File             : conditionsExample.js
 * Business Service : XX Batch Condition Examples   (TEST service, do not ship to production)
 * Method           : RunAll        output property "Result" = one line per case with PASS / FAIL
 *
 * Needs the wrapper "XX Batch Orchestrator" (BatchOrchestratorBS.js, with conditions support).
 * Uses only the out-of-the-box "Workflow Utilities" / "Echo" method, so no custom services are needed.
 *
 * HOW TO RUN
 *   Business Service Simulator: Service = XX Batch Condition Examples, Method = RunAll, Run.
 *
 * ONE batch call runs every case below. The "Check" step supplies the data the conditions are
 * tested against, and the batch call itself carries two parameters (Mode, OrderQty) that are read
 * with ${Input.Name}. Each case is an Echo step that either runs (Success) or is Skipped.
 *
 * Data in "Check":  AccountId = 1-ABC, Status = Active, Credit = 250, Type = External,
 *                   Name = First Bank Ltd, AccountNumber = 1-ABC (and NO Region property)
 * Batch parameters: Mode = FULL, OrderQty = 3 (and NO "Missing" property)
 *
 * CONDITION QUICK REFERENCE
 *   Operators : ==  !=  <  <=  >  >=   (or EQ NE LT LE GT GE)   CONTAINS  STARTSWITH  ISNULL  NOTNULL
 *   Type      : "Auto" (default: numeric if BOTH sides are numbers, else text) | "Number" | "String"
 *   IgnoreCase: "Y" for case-insensitive text compare
 *   Several conditions on a step combine with AND (default) or OR (step property ConditionLogic = "OR").
 *   An empty value, or a property that does not exist, counts as null.
 */

var BATCH_BS = "XX Batch Orchestrator";

function Service_PreInvokeMethod (MethodName, Inputs, Outputs)
{
	if (MethodName == "RunAll")
	{
		var text = "";
		try
		{
			text = RunAllConditionExamples();
		}
		catch (e)
		{
			text = "Exception: " + e.toString() + " | " + TheApplication().GetLastErrText();
		}
		Outputs.SetProperty("Result", text);
		return (CancelOperation);
	}
	return (ContinueOperation);
}

function RunAllConditionExamples ()
{
	var steps = new Array();
	var want = {};          // step name -> expected status ("Success" or "Skipped")

	// ---- the data every condition is tested against ------------------------------------------
	steps[steps.length] = NewStep("Check", "Workflow Utilities", "Echo",
		{"AccountId": "1-ABC", "Status": "Active", "Credit": "250", "Type": "External",
		 "Name": "First Bank Ltd", "AccountNumber": "1-ABC"}, null, null);

	// ==========================================================================================
	// SINGLE CONDITIONS
	// ==========================================================================================

	// 1. Run only if the previous step returned an Id
	AddCase(steps, want, "C01_NotNullId", "Success", null,
		new Array(C("${Check.AccountId}", "NOTNULL", null, null, null)));

	// 2. Status is Active (exact text, case-sensitive)
	AddCase(steps, want, "C02_StatusExact", "Success", null,
		new Array(C("${Check.Status}", "==", "Active", null, null)));

	// 3a. Same check in lower case is FALSE when case-sensitive ...
	AddCase(steps, want, "C03a_CaseSensitive", "Skipped", null,
		new Array(C("${Check.Status}", "==", "active", null, null)));

	// 3b. ... and TRUE with IgnoreCase = Y
	AddCase(steps, want, "C03b_IgnoreCase", "Success", null,
		new Array(C("${Check.Status}", "==", "active", null, "Y")));

	// 4. Credit is under 500 (Auto = numeric compare, because both sides are numbers)
	AddCase(steps, want, "C04_CreditLess", "Success", null,
		new Array(C("${Check.Credit}", "<", "500", null, null)));

	// 5. Type is not Internal
	AddCase(steps, want, "C05_TypeNotInternal", "Success", null,
		new Array(C("${Check.Type}", "!=", "Internal", null, null)));

	// 6. Name contains "Bank"
	AddCase(steps, want, "C06_NameContains", "Success", null,
		new Array(C("${Check.Name}", "CONTAINS", "Bank", null, null)));

	// 7. Account number starts with "1-"
	AddCase(steps, want, "C07_AcctNumStarts", "Success", null,
		new Array(C("${Check.AccountNumber}", "STARTSWITH", "1-", null, null)));

	// 8. Caller asked for a full run (parameter set on the batch call)
	AddCase(steps, want, "C08_CallerMode", "Success", null,
		new Array(C("${Input.Mode}", "==", "FULL", null, null)));

	// 9. Earlier optional step was skipped (a skipped step resolves to empty values).
	//    "Hold" runs only for suspended accounts, so it is skipped here ...
	AddCase(steps, want, "Hold", "Skipped", null,
		new Array(C("${Check.Status}", "==", "Suspended", null, null)));
	//    ... so its output is empty and this step runs.
	AddCase(steps, want, "C09_PriorSkipped", "Success", null,
		new Array(C("${Hold.Msg}", "ISNULL", null, null, null)));

	// ==========================================================================================
	// TWO OR MORE CONDITIONS ON ONE STEP
	// ==========================================================================================

	// 10. Range, AND (default): Credit >= 100 AND Credit <= 1000
	AddCase(steps, want, "C10_RangeAnd", "Success", null,
		new Array(C("${Check.Credit}", ">=", "100", null, null),
		          C("${Check.Credit}", "<=", "1000", null, null)));

	// 11a. Either value, OR: Status is Active OR Pending
	AddCase(steps, want, "C11a_EitherOr", "Success", "OR",
		new Array(C("${Check.Status}", "==", "Active", null, null),
		          C("${Check.Status}", "==", "Pending", null, null)));

	// 11b. Same OR, but neither value matches -> skipped
	AddCase(steps, want, "C11b_EitherOrNone", "Skipped", "OR",
		new Array(C("${Check.Status}", "==", "Pending", null, null),
		          C("${Check.Status}", "==", "Suspended", null, null)));

	// 12. Safe number check: NOTNULL first, then the numeric compare
	AddCase(steps, want, "C12_SafeNumber", "Success", null,
		new Array(C("${Input.OrderQty}", "NOTNULL", null, null, null),
		          C("${Input.OrderQty}", ">", "0", "Number", null)));

	// ==========================================================================================
	// CASES THAT ARE SKIPPED
	// ==========================================================================================

	// 13. Credit is not above 500 (it is 250)
	AddCase(steps, want, "C13_CreditTooLow", "Skipped", null,
		new Array(C("${Check.Credit}", ">", "500", null, null)));

	// 14. A batch parameter that the caller did not pass counts as null
	AddCase(steps, want, "C14_MissingParam", "Skipped", null,
		new Array(C("${Input.Missing}", "NOTNULL", null, null, null)));

	// 15. OR where one side is a null check on a property that does not exist (Region)
	AddCase(steps, want, "C15_NullOrLow", "Success", "OR",
		new Array(C("${Check.Region}", "ISNULL", null, null, null),
		          C("${Check.Credit}", "<", "100", null, null)));

	// ---- one network call / one server round trip ----------------------------------------------
	var out = RunBatch(steps, {"Mode": "FULL", "OrderQty": "3"});

	// ---- readable verdict per case -------------------------------------------------------------
	var text = "Batch Status: " + out.GetProperty("Status") + "\n";
	text += Pad("Step", 22) + Pad("Status", 10) + Pad("Expected", 10) + "Verdict\n";

	var pass = 0, fail = 0, i, r, name, status, exp2, verdict;
	for (i = 0; i < out.GetChildCount(); i++)
	{
		r = out.GetChild(i);
		if (r.GetType() != "StepResult") continue;

		name   = r.GetProperty("Name");
		status = r.GetProperty("Status");
		exp2   = want[name];

		if (exp2 == null)         { exp2 = "";  verdict = "-"; }
		else if (exp2 == status)  { verdict = "PASS"; pass++; }
		else                      { verdict = "FAIL"; fail++; }

		text += Pad(name, 22) + Pad(status, 10) + Pad(exp2, 10) + verdict;
		if (r.GetProperty("ErrorMessage") != "") text += "   " + r.GetProperty("ErrorMessage");
		text += "\n";
	}
	text += "Passed " + pass + ", failed " + fail + "\n";
	out = null;
	return text;
}

/* ------------------------------------------------------------------------------------------
 * USING CONDITIONS IN YOUR OWN CODE
 * ------------------------------------------------------------------------------------------
 *
 * Server script (uses the helpers below):
 *
 *   var step = NewStep("Notify", "XX Notify Service", "SendMail", {"AccountId": "${GetAcct.AccountId}"}, null, null);
 *   AddCondition(step, "${GetAcct.AccountId}", "NOTNULL", null, null, null);   // AND (default)
 *   AddCondition(step, "${GetAcct.Credit}", "<", "500", null, null);
 *
 *   var review = NewStep("Review", "XX Review Service", "Open", {}, null, null);
 *   review.SetProperty("ConditionLogic", "OR");                                // OR
 *   AddCondition(review, "${GetAcct.Status}", "==", "Active", null, null);
 *   AddCondition(review, "${GetAcct.Status}", "==", "Pending", null, null);
 *
 * Open UI (PM / PR), using BatchClient.js:
 *
 *   var step = BatchClient.newStep("Notify", "XX Notify Service", "SendMail", { "AccountId": "${GetAcct.AccountId}" });
 *   BatchClient.addCondition(step, "${GetAcct.AccountId}", "NOTNULL");
 *   BatchClient.addCondition(step, "${GetAcct.Credit}", "<", "500");
 *
 * Same conditions written as a property set (for example in the Simulator, as XML; use LT instead of <):
 *
 *   <PropertySet type="Step" Name="Notify" Service="XX Notify Service" Method="SendMail">
 *     <PropertySet type="Condition" Left="${GetAcct.AccountId}" Operator="NOTNULL"/>
 *     <PropertySet type="Condition" Left="${GetAcct.Credit}" Operator="LT" Right="500"/>
 *     <PropertySet type="Inputs" AccountId="${GetAcct.AccountId}"/>
 *   </PropertySet>
 *
 * Not possible: mixing AND and OR on one step, e.g. (A AND B) OR C. Use two steps, or put that
 * logic inside the business service that the step calls.
 * ------------------------------------------------------------------------------------------ */

/* ------------------------------------------------------------------------------------------
 * HELPERS
 * ------------------------------------------------------------------------------------------ */

// Condition description used by AddCase (right/type/ignoreCase may be null).
function C (left, op, right, type, ignoreCase)
{
	return {"left": left, "op": op, "right": right, "type": type, "ic": ignoreCase};
}

// Adds an Echo step with conditions to the step list and records the expected status.
//   logic: null (= AND) or "OR"
function AddCase (steps, want, name, expected, logic, conds)
{
	var step = NewStep(name, "Workflow Utilities", "Echo", {"Msg": "Ran " + name}, null, null);
	if (logic != null && logic != "") step.SetProperty("ConditionLogic", logic);

	for (var i = 0; i < conds.length; i++)
		AddCondition(step, conds[i].left, conds[i].op, conds[i].right, conds[i].type, conds[i].ic);

	steps[steps.length] = step;
	want[name] = expected;
}

// Adds a Condition child to a step. Call it BEFORE the step is added to a batch (AddChild copies).
function AddCondition (step, left, op, right, type, ignoreCase)
{
	var c = TheApplication().NewPropertySet();
	c.SetType("Condition");
	c.SetProperty("Left", left);
	c.SetProperty("Operator", op);
	if (right != null)                        c.SetProperty("Right", right);
	if (type != null && type != "")           c.SetProperty("Type", type);
	if (ignoreCase != null && ignoreCase != "") c.SetProperty("IgnoreCase", ignoreCase);
	step.AddChild(c);
	c = null;
}

// Builds one "Step" property set.
function NewStep (name, service, method, inputProps, childPSList, stopOnError)
{
	var step = TheApplication().NewPropertySet();
	step.SetType("Step");
	step.SetProperty("Name", name);
	step.SetProperty("Service", service);
	step.SetProperty("Method", method);
	if (stopOnError != null && stopOnError != "")
		step.SetProperty("StopOnError", stopOnError);

	var inp = TheApplication().NewPropertySet();
	inp.SetType("Inputs");
	if (inputProps != null)
	{
		for (var k in inputProps) { inp.SetProperty(k, inputProps[k]); }
	}
	if (childPSList != null)
	{
		for (var i = 0; i < childPSList.length; i++) { inp.AddChild(childPSList[i]); }
	}
	step.AddChild(inp);
	inp = null;
	return step;
}

// Calls the wrapper with an array of steps. options = batch-level properties, or null.
// Every option is readable in conditions and inputs as ${Input.Name}.
function RunBatch (steps, options)
{
	var inp = TheApplication().NewPropertySet();
	var out = TheApplication().NewPropertySet();
	if (options != null)
	{
		for (var k in options) { inp.SetProperty(k, options[k]); }
	}
	for (var i = 0; i < steps.length; i++)
	{
		inp.AddChild(steps[i]);
		steps[i] = null;
	}
	var svc = TheApplication().GetService(BATCH_BS);
	svc.InvokeMethod("ExecuteBatch", inp, out);
	svc = null; inp = null;
	return out;
}

// Right-pads text with spaces to a fixed width (for the readable result).
function Pad (s, width)
{
	s = "" + s;
	while (s.length < width) s = s + " ";
	return s;
}
