# t1-label-printer-1 (helpdesk: an image)

Draft 20261120T125555295Z-023a3b7a for cust-a, status draft, cost 0.34822759999999997 US dollars (API-equivalent).

## The asker's message

> The label printer in the shipping room has printed only blank labels since this morning, and now it shows the screen in the picture. Orders are piling up.

## Reply to the asker (draft)

Your screenshot shows the printer can't find the gaps between the labels, which is why it stopped. Blank labels usually mean the roll is upside down, the ribbon is missing or used up, or the printer needs recalibrating after a new roll was put in.

I haven't confirmed which of those it is yet, so please don't press Cancel all on the printer. That would delete the 12 orders that are waiting. Pressing Retry later will print them.

Someone from IT will check the label roll and recalibrate the printer next. If you're used to changing rolls, you can check that the labels face up and run under the guides in the meantime. Then let IT know what you found.

## IT note (draft)

Mode: Fix card
## Fix
Assumed setup: a shipping-room thermal label printer on a Windows PC, make and model not given (no company profile given). Tell me what your company runs for a better answer.

**What's wrong:** The printer cannot find the label gaps, so it prints blank labels.
**Do this:**
1. Open the cover; check a label roll is loaded, labels face up.
2. If labels need a ribbon, check one is fitted and not used up.
3. Feed labels under the guides through the gap sensor; close the cover.
4. Run media calibration from the printer's menu, or by holding its feed button.
5. Print one test label, then press Retry. Never press Cancel all.

**Done when:** The test label shows text and the 12 waiting jobs print readable labels.
**Stop if:** Calibration fails with good labels loaded, or the error returns.
**Tell the user now:** IT is checking the label roll and printer. Please keep all waiting print jobs.
**Tell the user when done:** The label printer prints readable labels again; waiting orders printed.

## Details
- **No runbook covers this.** These steps are reasoning from the error on the screen, not a known fix. The guide excerpt we were sent is about guest Wi-Fi and doesn't apply here.
- **Evidence:** The screenshot shows "Error 41: Media out. The printer cannot find the gap between labels. Load a label roll and run media calibration," with 12 jobs waiting. The directory lookup found the asker's account but no devices assigned to them, so we have nothing on record about this printer.
- **Likely cause (not confirmed):** Blank labels since this morning usually mean the roll was swapped. Common versions:
  - The labels went in upside down.
  - Labels that need a ribbon were loaded with no ribbon, or the ribbon ran out.
  - The roll is a different size and the printer was never recalibrated for it.

  The gap error then followed once the printer lost track of the labels.
- **Why not Cancel all:** That deletes the 12 queued orders. Retry sends them again once the media is fixed.
- **If the error persists with a good roll:** The gap sensor may be dirty or faulty. Clean it as the maker's manual says, then escalate to the printer vendor with the model, the error code and the steps already tried.
- **Who does it:** A shipping-room staff member or an on-site tech does each step. Aegis only advises.
- Step 4 (media calibration): R1, no gate. Proof: The test label prints with text, lined up on the label.
- Step 5 (Retry the queue): R1, no gate. Proof: The waiting-jobs count drops to 0 and the labels are readable.
- **Jira note:** Shipping label printer showed Error 41 (media out, no label gap found) after printing blank labels since this morning, with 12 jobs queued. Media reloaded and checked, printer recalibrated, test label printed, queue retried. Cause: [confirm: roll orientation, ribbon, or media size].

```aegis-desk
Gate: none
```

## Lookup log (the record this draft's claims are held to)

1. directory UDEMOA01: ok: directory: account [UPN] ([FIRST_NAME]), 0 device serial(s) assigned

## Problems the app found

none

## The session's tool calls

- Read
- Grep
- Read
- Grep
