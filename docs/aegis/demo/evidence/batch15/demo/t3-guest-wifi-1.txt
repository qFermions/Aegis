# t3-guest-wifi-1 (helpdesk: a guide match)

Draft 20261120T125853908Z-a365b971 for cust-a, status draft, cost 0.3586408 US dollars (API-equivalent).

## The asker's message

> A partner is running a workshop here this afternoon with about 15 visitors. How do they get on the guest Wi-Fi?

## Reply to the asker (draft)

Yes, your visitors can use the guest Wi-Fi. With a group of around 15, though, the usual one-day reception vouchers aren't the route: the IT team sets up access for the whole event instead.

We couldn't match your Slack account to the staff list, so IT will first confirm which staff member is hosting the workshop. They'll then pass the guest network details to that person.

There's nothing you need to do for now. Visitors should only use the guest network, never the staff one, and the staff Wi-Fi password should not be shared with them. Someone from IT will reply in this thread next.

## IT note (draft)

Mode: Fix card
## Fix
Assumed setup: a separate guest Wi-Fi network on Cisco Meraki access points, run by your own guest Wi-Fi guide (no company profile given). Tell me what your company runs for a better answer.

**What's wrong:** 15 workshop visitors need guest Wi-Fi; groups over 10 go through IT.
**Do this:**
1. Confirm who hosts the workshop; the asker isn't in the staff directory.
2. Open the guest Wi-Fi guide's event section; the excerpt we have stops mid-sentence.
3. Set up the event access the guide names, for about 15 visitors, ending today.
4. Give the host the guest network name and access details in person.
**Done when:** a visitor's phone joins the guest network and loads a website.
**Stop if:** visitors ask for the staff network, printers or internal systems.
**Tell the user now:** IT is arranging guest Wi-Fi for your workshop visitors.
**Tell the user when done:** Your workshop's guest Wi-Fi details are ready for visitors.

## Details
- **Why IT and not reception:** the customer's guest Wi-Fi guide says a reception voucher works for one day on up to two devices. For an event with more than 10 visitors, the host asks IT for a "gro…" (the excerpt is cut off there). It probably means group access, but that isn't confirmed. Step 2 is there so the tech reads the full guide and uses whatever it names.
- **No Aegis runbook covers this.** These steps follow the customer's guide plus general reasoning; they are not a known fix. No vendor page was fetched, so the card names no Meraki menu path. Use the path from the customer's own guide.
- **Unknown requester:** the directory lookup found no person with this Slack user id (lookup 1). This is not a sign of compromise: guest access only reaches the guest network. But the guide says the *host* asks IT. Before handing over details, confirm that a staff member owns this partner workshop.
- **Least privilege:** use the guest network only, never the staff network or its password. Access should end when the workshop day ends. Hand the details to the confirmed host, not into a public channel.
- An administrator makes each change; Aegis only advises.
- Step 3 (set up the event's guest access): R1, no gate. Proof: a visitor's device joins the guest network and loads a website.
- Rollback: revoke or expire the event access in the guest Wi-Fi system.

**Verification checklist**
- [ ] A staff host is confirmed for the workshop
- [ ] Event access is set up for about 15 people and ends today
- [ ] One visitor device tested on the guest network
- [ ] No staff network credentials were shared

**Jira-ready note:** Partner workshop, about 15 visitors, guest Wi-Fi needed today. Under the customer's guest Wi-Fi guide, more than 10 visitors means IT event access instead of reception vouchers. Requester's Slack ID not found in the directory; staff host confirmed: [ADMIN_NAME/host]. Event guest access set up, ends end of day. Tested on one visitor device. Resolved: yes/no.

```aegis-desk
Gate: none
```

## Lookup log (the record this draft's claims are held to)

1. directory UDEMOA02: ok: directory: no person with this Slack user id

## Problems the app found

none

## The session's tool calls

- Read
- Grep
