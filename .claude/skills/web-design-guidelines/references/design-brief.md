# Design brief

Questions to settle with the owner before building a new surface or restyling one. Read the code and the owner's earlier messages first, and never ask what they already answer.

## How to ask

- One topic at a time, the decision that changes the most first. Give two to four concrete options, recommend one, and say what it costs.
- Point at something visible: a live example, a component in the site, or a rough version on localhost. The owner judges by using it, not from screenshots.
- Push back when an answer conflicts with an earlier one, with accessibility, or with a license. Say what breaks and offer the nearest option that works.
- Small things with an obvious default are not questions. List them as assumptions at the end.
- Stop when the answers are enough to build from. Write the brief back in ten lines or fewer and get a yes before touching code.

## What to settle

1. **Job.** Who uses it, what they came to do, and the one action that matters. Is the visitor using a tool here, or looking at a piece of work?
2. **Shape.** Size at rest and open, on a laptop and on a phone. Anchored, movable, or full screen on phones. What stays put when the content changes.
3. **Growth.** The next three features it must hold, and where each would go: a tab, a view, the settings menu. If there is no place for one, the shape is wrong.
4. **States.** List each state from idle to failure, with what is visible, what is locked and what the main action says in each one.
5. **Look.** One reference and what to take from it: the depth, the density, the motion or the color, not all of it. How it behaves in the other theme and with the visitor's own colors.
6. **Depth.** How many layers, and how each one stands apart from the one below.
7. **Motion.** The one moment worth noticing. Everything else is feedback. What happens when it is interrupted, reversed or reduced.
8. **Attention.** What may call for attention unasked, how often, and when it gives up.
9. **Parts.** Which shadcn/ui component or library covers each part, its license, and what is left to write by hand.
10. **Done.** What the owner will try on localhost to say yes, and which tests hold it in place.
