# The software factory

How an idea becomes live software when AI agents do the building, and a person decides what to build and when it goes live.

![The software factory, in three rows. Ask: a person has an idea, a front desk agent saves it, it waits in a queue, a lead agent plans it. Build: a team of agents makes a draft, a script marks it ready, automated checks, a reviewer and a tester each pass it or send it back, and a merge gate asks whether all passed, and sends it back if not. Ship: a test site, a report, and the person decides on the release: yes makes it live, not right sends it back with a new rule or check. Below: the factory watches its agents every hour, compares work with usage every two hours, and tries one change to itself a day.](factory.png)

- `factory.mmd` is the source, in [Mermaid](https://mermaid.js.org/syntax/flowchart.html): plain text, edited by hand. GitHub draws it when you open the file.
- `factory.png` is for sending and for slides. `factory.svg` stays sharp at any size; open it in a browser.

After a change to the source, make both images again (Mermaid's own command-line tool, MIT license, version 12.2.0; the images are drawn with a font like Arial):

```bash
npx -p @mermaid-js/mermaid-cli@12.2.0 mmdc -i factory.mmd -o factory.svg -b white
npx -p @mermaid-js/mermaid-cli@12.2.0 mmdc -i factory.mmd -o factory.png -b white -s 2
```

This folder stands alone and can be copied to another repository as it is.

## Drawn the way others draw theirs

Boxes and arrows from left to right, a gate as a diamond, dotted arrows for what goes back, and few colors, as in [jonbaldie/software-factory](https://github.com/jonbaldie/software-factory), [addyosmani/factory](https://github.com/addyosmani/factory), [Anthropic's agent workflows](https://www.anthropic.com/engineering/building-effective-agents), [OpenAI's agent graphs](https://github.com/openai/openai-agents-python/blob/main/docs/visualization.md) and [GitLab's pipelines](https://docs.gitlab.com/ci/pipelines/pipeline_architectures/). The key follows the [C4 model's advice](https://c4model.com/diagrams/notation) that every diagram has one.
