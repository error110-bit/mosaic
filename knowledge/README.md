# Knowledge

Short notes on topics, with a source for every fact. Lessons are built from these notes, so anyone can check where a lesson's facts come from.

You don't need to write code to add one.

## Add a topic

1. Copy [gradient-descent.md](gradient-descent.md) and name your file after the topic, such as `how-vaccines-work.md`. Use lowercase letters, numbers and hyphens.
2. Replace the contents, keeping the same headings:

   | Heading | What goes in it |
   | --- | --- |
   | `Review:` | `unreviewed` until a person has checked every fact against its source, then `reviewed` |
   | `Keywords:` | Other words people might use for the topic, separated by commas |
   | `In short` | The whole idea in one or two sentences |
   | `Facts` | One fact per line, ending with its source, like `[book: Chapter 4]` |
   | `Common mix-ups` | What people often get wrong, and what is true, with a source |
   | `Ways to show it` | Ideas for pictures, comparisons or experiments. No source needed. You can leave this section out |
   | `Sources` | Each source's short name, title and link |

3. Check it:

   ```bash
   npm run check:knowledge             # the format, and that every fact has a source
   npm run check:knowledge -- --links  # also opens each link to see if it works
   ```

Using an AI coding agent? Ask it to "make a lesson about" your topic. It looks here first. If the topic is missing, it finds sources, drafts the note, and builds a lesson from it, following [these steps](../.mosaic/skills/topic-to-lesson/SKILL.md). Drafts still need a person to check them.

The checker can't tell whether a fact is true, or whether the source really says it. A person has to do that.

## Rules

- **Use your own words.** Don't copy sentences from a source. The link lets people read the original.
- **Prefer the best source you can find:** official documentation, standards, universities, textbooks and research papers. Avoid sites that don't say who wrote them.
- **Only write what the source says.** Open it and find the place. Name the section, so others can find it too.
- To name two sources for one fact, separate them with a semicolon: `[book: Chapter 4; loss: Types of loss]`.
