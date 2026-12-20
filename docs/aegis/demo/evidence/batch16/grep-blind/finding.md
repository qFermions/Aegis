# A deny rule made every sealed session's Grep find nothing (found and fixed 2026-12-18)

**What was wrong.** Breaker round 4's wall fix (`fabc5de2`, 2026-12-14) denied the Mac's boot volume link whole: `Read(//Volumes/Macintosh HD/**)`. That link opens `/`. For Grep the CLI (2.1.330) follows the links of a rule's folder, so the rule read as "deny everything" and every search a session made came back empty, in the repository too. Nothing said so: the tool answers "No files found". Read and Glob worked.

**How it was found.** The defensive real-session test of decision 23 (invented files): its control rows, a search that had to find something, found nothing. Ten small sessions then halved the 165 rules down to that one (`bisect-before.txt`).

**What it touched.** Batch 16's head only (`25039410` and earlier hold no such rule, so batches 13 to 15 and their runs are not affected). Thread run 1 had started on it and was stopped after 4 of 78 turns (2.37 US dollars, API-equivalent); those turns count nowhere and are kept in `~/aegis-demo-runs/batch16/threads-run1-stopped-grep-blind/`.

**The fix.** Each denied path gets its own rule under the link; the link itself is not denied. `git-wall.test.js` has a new test for the whole class: no deny rule, with the links of its folder followed, holds the knowledge, the runbooks or the docs a session searches. Red on the old code (4 tests), green after (214 of 214 in `scripts/eval/judged`).

**A check that changed, for the owner to see.** Round 4's test asserted that the boot volume's link is denied whole, which is the bug itself. It now asserts that what the rules deny is denied under that link. The simulated-volume half of that test is unchanged. Two exact-list tests take the new rules; nothing they listed before is gone except the two rules on the link.

**Proof in real sessions** (`live-after.txt`, made by `../tools/wall-session-check.js`; invented files, 0.16 US dollars): 69 of 69 rows hold. Read, Grep and Glob each refuse a denied file or folder under another letter case, the Kelvin sign, a long s, a sharp s, a ligature, U+1FEF, U+037E, NFC, NFD and a mix of both, a dot-named folder, `/System/Volumes/Data`, `/.nofollow`, `/.vol`, the boot volume's link once and twice, dot segments and a symbolic link; each finds the open file and the repository's knowledge and runbooks; none shows a case file.

**What it does not prove.** Another CLI version, another operating system, a hard link (a second name for the same file, which no path rule can see), or a file system other than this Mac's.
