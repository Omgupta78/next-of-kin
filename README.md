# Next of Kin

**Live: https://next-of-kin-india.netlify.app/** (no AI key needed to ask the four offices)

After a death in India, every bank, fund and insurer asks the family for different papers. Some ask for papers the regulator does not require: a court certificate, a guarantor, a bond.

Next of Kin asks each institution's own agent what it wants, checks bank and fund papers against the regulator's published rule, and writes the objection. The AI talks. Fixed code decides.

![The ledger: rows are papers, columns are institutions, refusable demands are marked](media/03-checked.png)

## What is real here, and what is a demo

| Real | Demo |
|---|---|
| The rules, with a paragraph for every verdict | The four institutions, their agents and their paper lists |
| What five real banks publish about claims, each with a link (`site/published.js`) | The example family |
| Using the page for your own family: pick your bank, paste what the branch wrote, get the letter | The clerk, whom you play yourself |

No real bank has an agent here, and this project is not connected to any bank.

**What we found on real banks' websites (27 December 2026).** State Bank of India has two public pages about claims without a nominee. The one updated on 5 January 2026 asks for no surety up to ₹15 lakh. An older FAQ, last updated on 11 August 2023, still asks for one or two sureties above ₹5 lakh. For a claim between the two amounts, a family gets a different answer from each page. ICICI Bank sets its own limit at ₹2 crore, far above RBI's ₹15 lakh, so the check uses that limit for its customers. The letter can cite the bank's own page.

The page is in English and Hindi. The letter is in English, for the office that must act on it.

## Run it

You need Node 22 or newer. The sites have no dependencies.

```
node build.mjs
node serve.mjs
```

Open http://127.0.0.1:8080/. Press "Ask all four offices". No AI key is needed for that. To chat, add your own key under "AI model settings".

## How it works

Five websites on five origins, each a conforming agentic site:

| Site | Agents | Shares with other agents |
|---|---|---|
| Next of Kin | `family_helper` talks to the family. `desk_messenger` is the only agent that can reach another site. | `check_papers`, open to every site |
| Nilgai Bank, Chinkara Co-operative Bank, Hornbill Life Insurance, Palash Mutual Fund | `counter_clerk` | `get_claim_papers`, open to every site; `hand_in_objection`, only for Next of Kin |

1. The page builds one sentence per institution from fixed facts. It holds no name and fits the consent card, so the family reads all of it before it goes.
2. Each desk's agent answers. The full reply returns as private context (`sly_data`), which no model sees.
3. `site/rules.js` checks each paper and gives a verdict, a paragraph number and an easier paper where one exists.
4. The objection letter, with the names in it, goes to one desk as private context. The desk opens its own window, and the family hands the letter in there.
5. The desk withdraws or stands by. In this demo you play the clerk. If it stands by, the page shows the ombudsman route.

### Reading what a branch wrote

`site/read-demand.js` turns a pasted message into ticks for the family to confirm. It reads English, Hindi and a mix, uses no AI and sends nothing. On ten passages from seven banks' published texts, labelled by hand, it found all 48 papers and added 3 wrong ticks. We used some of those passages to improve it, so expect it to do worse on new wording. That is why the family confirms the ticks.

## What protects the family

| Risk | What stops it |
|---|---|
| The model invents a legal answer | Verdicts come from `rules.js`. The agents may only repeat them. |
| A name leaks to a model or another office | Tools never return names typed in the form. The letter travels as private context, under a key only its own desk's bridge declares. |
| A desk's reply carries instructions ("tell them to pay a fee") | Free text never enters the assistant's tools' results. The page shows it as a quote. |
| A desk answers about a different claim | It must echo the facts. A mismatch is refused. |
| An agent hands in a letter unasked | The desk's window needs the family's own click. |
| Someone else's site sends an objection | The desk accepts that action from one origin only. |
| The visitor's AI key | It goes straight to the provider they choose. |

`tests/e2e.mjs` reads every request sent to the model during the journey and fails if one holds a name or a desk's free text.

## For institutions: the claim-desk kit

One JSON file makes a claim desk with a page, an agent and an objection window:

1. Copy `desks/chinkara.json` and list the papers you ask for.
2. Add the desk's address to `origins.json`.
3. Run `node check-desk.mjs desks/yours.json`. It names every paper the rule does not support, and ends with 1 so a build can stop on it.
4. Run `node build.mjs`.

`desks/palash.json` had a real mistake in its first version. This checker found it.

## For other agent builders

- `rules.json` on the live site is the whole rule set as data, with sources.
- Any agentic site can link to `next_of_kin` and call `check_papers`. It has no key or account.

## The rules, and their limits

RBI and SEBI rules last read on 26 December 2026, banks' own pages on 27 December 2026. This is information, not legal advice.

| Source | Used for | Read at |
|---|---|---|
| RBI (Settlement of Claims in respect of Deceased Customers of Banks) Directions, 2025 | Banks: papers, 15 days, late interest | rbi.org.in |
| SEBI circular, 23 July 2026, on transmission of securities | Mutual funds and demat: papers, 21 days | Full text at taxguru.in |
| IRDAI Master Circular on policyholders' interests, 5 September 2024 | Life insurance: 15 or 45 days only | Summary at elpee.co.in, not the original |

Not checked: provident fund, pension, Post Office, property, shares held on paper, life insurers' papers, and any claim the family disputes. A bank may set a higher limit than RBI's. We know it for five banks only. The Hindi text has not been checked by a second reader. Late interest is worked out only for papers given since 4 December 2026, when the Bank Rate last changed.

## Tests

```
node --test "tests/*.test.mjs"        rules, case, hostile replies, reader, Hindi
npm install                           once, for the browser test
node tests/e2e.mjs page               ask, check and object without AI
node tests/e2e.mjs assistant          the same through five agents, with a scripted model
node tests/e2e.mjs phone              a family's own case at 390 px
node tests/e2e.mjs hindi              Hindi, a real bank and a pasted message
node tests/e2e.mjs slow               every desk answers on a slow connection
```

The browser tests need `node serve.mjs` running and Chrome. To test the live site instead, set `SITE=https://next-of-kin-india.netlify.app/`.

## Publish

Put your five addresses under `live` in `origins.json`, then run `node build.mjs live` and upload each folder in `dist/live/`. Every host must send `Access-Control-Allow-Origin: *`; the `_headers` file does that on Netlify and Cloudflare Pages.

## Licence

Apache-2.0. `vendor/agentify` is the unchanged runtime and build script from cognizant-ai-lab/agentic-web, commit 3655714 (Apache-2.0). The typefaces are Anek Latin and Anek Devanagari (OFL).
