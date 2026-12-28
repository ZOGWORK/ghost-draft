# Making a part look finished
[designing-parts.md](designing-parts.md) makes a part correct. This guide is for parts that people see or hold: cases, covers, knobs, stands, grips. Read it before you plan one, and again before you say that it is done.

A correct box with four screws is a prototype. What separates it from a product is a small number of decisions, each made on purpose and then repeated everywhere. Sizes here are rules of thumb in mm, for things about the size of a hand. The user's own numbers and the thing in front of you come first. No part has been built live from this guide yet.

## 1. Decide the look before the features
Write these five lines in the plan, before any sketch. If a line is empty, the part will look like the default.

1. **What it sits beside.** A case for a mouse is seen next to that mouse. Name two or three things about the product that the part should answer: its outline, its largest curve, where its parting line runs. Ask for a photo or look at one if you can. Don't copy logos or brand marks.
2. **The one idea.** One sentence, one feature: "a single curve from front to back", "a thin lid floating over a dark gap". Everything else stays quiet.
3. **The outline.** Describe the shape from the side and from above, in words. If both answers are "a rectangle", think again: the outline is what people see first, and no fillet repairs it later.
4. **The radius family.** Three sizes, no more (section 3).
5. **The gap and the edge.** One gap width between parts, and one small edge break.

Offer the user two or three different ideas in a sentence each when the look is open and matters to them. Different means another outline or another way to open, not another radius.

## 2. Outline and proportion
- **Work from the contents outward**, then shape what is left. The inside is fixed by the object and its clearance. The outside doesn't have to be the inside plus a wall.
- **Avoid near misses.** Two sizes are the same or clearly different, by a quarter or more. A 58 × 60 face looks like a mistake.
- **Divide unevenly.** A lid that is a third or a quarter of the height looks chosen. A split in the exact middle looks like two halves.
- **Make it look lighter than it is.** A large chamfer or an inset foot at the bottom puts the base in shadow, and a tall box looks lower.
- **Give flat faces a reason to be flat.** One gentle crown on the top does more than ten details. Leave flat what sits on a table or a print bed.
- **Keep one direction.** When the part has a front, the slope, the vents and the opening point the same way.

## 3. Radii are a family
| Name | Where | Size |
| --- | --- | --- |
| Large | The corners of the outline, seen from above | 8 to 20, or taken from the product |
| Middle | Where faces meet, edges that a hand holds | 2 to 4 |
| Small | Every other outside edge | 0.5 to 1 |

- Make them variables (`r_big`, `r_mid`, `r_small`) and use nothing else.
- **Nested corners share a centre**: outer radius = inner radius + wall. A cut-out near a corner follows it: its radius = the corner's radius − the distance between them. Equal radii on nested shapes make the wall look thick in the corner.
- The large radius belongs in the outline's sketch (`cornerRadius`), before the shell, so that the wall stays even. The middle and small ones are fillets at the end, larger first.
- No sharp outside edge is left by accident. A crisp edge can be the idea, and then it is crisp all the way along.
- An edge changes size only at a corner or a parting line, never halfway.

## 4. Where parts meet
- **Show the seam or hide it.** A seam that is almost flush always looks wrong, because no process hits it. Either give the lid an even groove (0.5 to 1 wide, as deep as it is wide), or let one part clearly overlap the other.
- **One gap all the way round**, the same at the lid, the buttons and the port openings.
- **Hide the fasteners**: from below, under a foot, or by a snap fit. Screws that show are lined up, evenly spaced, counterbored to one depth, and at the same distance from both edges.
- **Say where to open it.** One thumb notch or a longer lip on one side, in the middle, and as wide as a thumb: 15 to 20.

## 5. Details
- **Line things up.** Holes, vents, ports and seams share centre lines and edges. Before you place one, name what it lines up with.
- **Group, don't scatter.** Vents are one block with one pitch, with the same margin on each side. Slot width and the bar between are equal, or one is clearly larger.
- **Match the ends.** Round slots go with round corners, square ones with crisp edges.
- **A port opening is a shape, not a hole**: rounded like the plug, with a small chamfer on the outside, centred on the socket.
- **Texture has a job**: grip where fingers go, nowhere else.
- **Take one thing away.** At the end, remove the detail that you can't explain in a few words.

## 6. Design for how it is made
- **Printed:** put the face that people see where the layers look best, not on supports. A curved top shows steps when it is almost level: keep it steeper, or put it on its side. On the bed use a chamfer, not a fillet.
- Text and logos only when asked for. Cut in, 0.5 deep, strokes at least 1 wide.
- Tell the user the colour and finish that you had in mind. It is half of the look, and the model doesn't show it.

## 7. Look at it
Numbers can't see. After the main shape, and again at the end, take a screenshot from the front, the right, above, and one corner view, with other parts hidden (`showOnly`, then `showAgain`). Answer each of these in words, from the picture:

1. Squint: is the outline good as a plain shadow?
2. Is the one idea the first thing that you see?
3. Which radius or gap doesn't belong to the family?
4. What almost lines up, and doesn't?
5. Which view did nobody design? It is usually the back or the bottom.
6. Would it look right beside the product from section 1?

Fix what you find in the sketch or the variable that causes it, not with another feature on top. Two rounds are normal. If you can't take a screenshot, say that the look is not checked.

**Report the look as you report the sizes**: the one idea, the radius family, the gap, what you left out, and what you are unsure about. Don't call it finished when nobody has looked.

## 8. Example: a case for a wireless mouse
Not run live. Sizes of the mouse come from the user or from measuring it.

| | Prototype | With this guide |
| --- | --- | --- |
| Outline | Box round the mouse's largest sizes | Seen from above it follows the mouse: a large radius at the palm end, a smaller one in front, flat sides |
| Side view | Rectangle | Low in front and higher at the palm, one curve, as the mouse itself |
| Split | In the middle, flush | Lid of a third, an even 0.8 groove all round |
| Closing | Four screws in the corners | Snap fit, with a thumb notch in front, on the centre line |
| Inside | Straight pocket | The mouse's outline + 0.5 all round, soft floor of 1.5 foam (say so), finger room at both sides |
| Edges | One 2 mm fillet everywhere | Outline 18, faces 3, everything else 0.8 |
| Bottom | Flat | 1.5 chamfer that lifts it visually, and flat for the print bed |

The one idea here is the side curve. So: no logo, no vents, no ribs outside.
