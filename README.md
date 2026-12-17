# DeepSeek peak pricing

A Paseo plugin: a pill above the composer that shows whether DeepSeek bills peak or off-peak rates right now, for the model the agent runs — and tells the truth about the route when that model reaches DeepSeek through an aggregator, as Oh My Pi (OMP) agents usually do.

![Composer pill at peak](assets/chip-peak.png)

DeepSeek doubles its API prices on weekdays 01:00–04:00 and 06:00–10:00 UTC, and charges half at every other hour and all weekend (Saturday/Sunday UTC). This plugin counts no holidays: weekday holidays follow the weekday windows. The pill carries a red dot and `DS Peak Rate` while DeepSeek's clock is at peak, a green dot and `DS Off-Peak Rate` while it is off-peak; the remaining time (e.g. `1Hr`) is in the details. Tapping it opens the current window, its end in UTC and your time, the route that bills you, and the per-million-token prices of that model.

## Oh My Pi (OMP) routes

OMP routes models by `provider/model` selector, and the first segment decides who bills you. This plugin reads that segment instead of guessing from the model name:

| Selector | Pill | Why |
| --- | --- | --- |
| `deepseek/deepseek-v4-pro` | Red/green peak pill | Billed by DeepSeek itself — the peak clock applies exactly. |
| `opencode-go/deepseek-v4.1-flash` | Red/green peak pill | Billed by OpenCode Go, which sets its own price; the pill still shows DeepSeek's clock, and the details name the route. |
| `opengateway/deepseek/deepseek-v4.1-flash-eco` | Red/green peak pill | Billed by OpenGateway; same DeepSeek-clock pill, route named in the details. |
| `openrouter/deepseek/…` (any other aggregator) | Red/green peak pill | Same rule: DeepSeek clock in the pill, aggregator named in the details. |

The pill shows DeepSeek's peak state and countdown on every route, with local peak/off-peak times in the details; who actually bills is second line in the details, not the headline. Provider names alone never trigger it: an `omp-deepseek` profile running Claude shows no pill, because only the selector decides.

## Install

Requires Paseo 0.18 or later.

From this folder (the checkout this fork is developed in):

```bash
paseo plugin install /absolute/path/to/paseo-deepseek-peak   # first time only
paseo plugin reload paseo-deepseek-peak                      # after every change
```

From upstream releases:

```bash
paseo plugin install git:https://github.com/openso-de/paseo-deepseek-peak.git@v0.1.4
```

Once the plugin is listed in the registry, `paseo plugin add openso-de/paseo-deepseek-peak` works as well.

## Settings

Settings → Plugins → DeepSeek peak pricing. The page opens with the current DeepSeek-direct state, then:

- **Only when DeepSeek bills double** (default): red pill at peak on direct routes, so an absent pill means cheap.
- **Always, red or green**: also shows the off-peak state and the next peak start.
- **Never**: no pill or chip.

The pill follows DeepSeek's peak clock on every route. Tap it for local peak/off-peak times and to see who bills that model; aggregator routes are billed by the aggregator, whose prices may differ from DeepSeek's card.

The settings page also has a **Clock** choice (UTC, your local time, or both) for window times, a **selector checker** (type any `provider/model` to see its route, family and rates before you switch), and a **live list** of DeepSeek agents on this host with their current pill state. The details sheet can copy a one-line status summary, and in a draft composer it adds a rough input-cost estimate for the typed prompt (direct routes only, labelled rough). While a composer is mounted, the plugin toasts once when the DeepSeek clock flips between peak and off-peak.

## How it works

The pill reads the clock and the model selector of the agent. It reads no files, opens no network connection and uses no key. Paseo plugins cannot hold back a send, so the pill reports prices and does not gate anything. Draft and New workspace composers, which have no agent yet, show the same state as a chip beside the composer controls, following the model you pick — picking Oh My Pi alone is not enough, because OMP can route any provider.

Peak windows live in `shared/pricing.ts`, together with the route classifier (`classifyDeepSeek` / `resolveChip`) that every surface shares. There is no holiday calendar: peak is Mon–Fri 01:00–04:00 and 06:00–10:00 UTC, and Sat/Sun UTC is off-peak all day. A change to DeepSeek's windows needs a plugin update.

## Development

`git.openso.de/openso/paseo-deepseek-peak` is the source of truth; GitHub is a push mirror that follows `main` and the `v*` tags on every push.

```bash
npm install
npm test          # route classification + chip decisions (Node >= 22)
npm run typecheck
paseo plugin install /absolute/path/to/this/repo   # first time only
paseo plugin reload paseo-deepseek-peak            # after every change
```

Release: bump `version` in `package.json`, commit, tag `vX.Y.Z`, push the branch and the tag. A registry update needs a new submission with the new tag.

## License

MIT
