# Workflow history

The rules for how work lands are in `CLAUDE.md` and the skills under
`.claude/skills/`. This page keeps what is behind them: old cases, and
@starquake's words that led to a rule. No session loads it by itself, so the
rules stay short (#554). Each entry names the rule and where it is now. The
words are quoted as they were.

## Questions and answers

- **Questions about a ticket or a PR go on GitHub, never in chat**
  (`CLAUDE.md`, *How work lands*). #441, @starquake: "Use the ticket
  comments."
- **Questions are checkboxes** (`design-slice`, Step 2). #529, @starquake:
  "Use checkboxes for all questions".
- **A mockup has no boxes: moving the card is the go** (`mockup`, Step 4).
  #608, @starquake: "This text below can go. To build I move it to build, if
  I have a comment I comment."

## The board and the sessions

- **A ticket that is ready to build waits in `Your sign-off`**
  (`work-the-board`, *Routing a ticket*). #450, @starquake: "If the Next step
  for a ticket is build, move it to Your sign-off."
- **Do not re-ask permission on a work state** (`work-the-board`). On
  mediumrogue, 2026-07-21, a large `Build` was held with "kick it off now, or
  park it?". The maintainer asked: *"why don't you pick up the needs build
  now?"*
- **The board session runs all builds; the Assistant session starts none**
  (`CLAUDE.md`, *Who does what*). #507, #527, @starquake: "This assistant session
  has builder sessions but they should be part of the board session".
- **What the board monitor watches comes from what a pass acts on**
  (`work-the-board`, *Loop form*). Every signal that was left out cost a real
  miss on mediumrogue.
- **A ticket that players notice only on a phone or tablet is built last**
  (`work-the-board`, the build cap). #551, @starquake: "The phone might work
  but it's not a priority".
- **Each builder writes its body file fresh, and reads it again right before
  `--body-file`** (`work-the-board`, the build cap). Once, one ticket's text
  ended up in another ticket (#527).
- **New feedback during other work goes in the queue** (`CLAUDE.md`). #527,
  @starquake: "if I have more feedback put it in a queue of things to work
  out but keep focus on what we were working on".
- **Rules live in the repository, not in Claude's memory** (`CLAUDE.md`).
  #527, @starquake: "Things kept in memory should be saved to the repo".
- **The board session tells the Assistant session what is new, and a script
  lists what waits** (`work-the-board/waiting.md`, #613). On 2026-12-31,
  @starquake approved #602 in a review on GitHub. The board session then
  rebased it in its own checkout, and GitHub showed nothing of that. When
  @starquake said in chat that it works, the Assistant session didn't read
  the reviews, and started the same rebase. `merge-pr` already said to read
  the reviews first, but the rule was missed, so now a script does the
  reading. @starquake: "Mmm so maybe the board loop should inform you of
  what happens?", and to the proposal: "File it".

## Pull requests and reviews

- **A parent issue with a sub-issue still open is never closed by a PR**
  (`build-slice`, *The PR* and *Finish*; `design-slice`, Step 1).
  starquake-recompiled#76 closed its #1 while four sub-issues were still
  open (starquake-recompiled#84).
- **How a review finding is sorted** (`build-slice`, *Review the whole
  diff*, #506). The rule comes from how @starquake answered 103 findings:
  when they chose something other than the recommendation, they mostly
  wanted it done now.
- **A call about what players see is checked in the running game first**
  (`build-slice`, *Review the whole diff*). On #480 the recommendation
  rested on a fact that the game would have shown was wrong.
- **A breaking change is fine except in the middle of a game** (`CLAUDE.md`,
  #506). @starquake: "There should be no breaking changes when we are in the
  middle of a game. Which is unlikely to be the case."
- **Every review runs at medium effort at most** (`build-slice`, *Review
  the whole diff*; `release`, #634). The sessions already ran at medium,
  but two rules still asked for a review at high effort. @starquake: "Can
  you set all effort to medium?", and then "Medium too" about those two
  reviews. A small change keeps its low-effort review.

## Testing

- **Claude runs the test plan itself** (`build-slice`, *Run the test plan
  yourself*, #506). @starquake: "I always prefer automated tests but if it
  needs manual tests: you do it."
- **The hand check looks at what comes after a change of state**
  (`build-slice`, *Run the test plan yourself*). In earlier tests, rescues
  stopped working after a death, and the menu still said fullscreen after
  Esc.
- **Claude merges a user-facing PR on its own judgement when its test left
  nothing for @starquake** (`merge-pr`, `build-slice`, #514). @starquake:
  "Yes, judge it yourself, starting with #492", and "We can dial it back if
  it doesn't work".
- **A replaced screenshot or mockup gets a new file name** (`build-slice`,
  `mockup`, #526, #527). @starquake: "it seems I was looking at a cached
  image. Make sure you change the name if you replace an image."

## Design

- **Everything loads before play, so loading during play is an open
  question** (`design-slice`, Step 2). #237 was specced to load ship sheets
  on first use. It was built and reviewed, and then closed without a merge.

## GitHub account and chat

- **Claude checks its account before it writes to GitHub** (`CLAUDE.md`,
  *Claude's account*, #527). Once, a merge and some comments went out under
  @starquake's name.
- **In chat, an issue or pull request number is a link** (`CLAUDE.md`,
  *Writing*, #527). @starquake: "make sure all PR/issue numbers are linked".
