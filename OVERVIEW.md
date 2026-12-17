# DeepSeek peak pricing

DeepSeek doubles its API prices on weekdays from 01:00 to 04:00 and from 06:00 to 10:00 UTC, and charges half at every other hour and all weekend (Saturday/Sunday UTC). No holidays are counted: weekday holidays follow the weekday windows. This plugin shows that state in the composer of an agent: a pill above the input with a red dot and `DS Peak Rate` while DeepSeek's clock is at peak, a green dot and `DS Off-Peak Rate` while it is off-peak (remaining time in the details). Agents that do not run a DeepSeek model show no pill. Draft and New workspace composers show the same state as a chip beside the composer controls.

## Oh My Pi (OMP)

Multi-provider agents such as Oh My Pi route DeepSeek models through aggregators as often as directly. The pill follows the route in the model selector (`provider/model`):

- `deepseek/deepseek-v4-pro` is billed by DeepSeek: red/green peak pill, countdown and rate card.
- `opencode-go/deepseek-v4.1-flash` and `opengateway/deepseek/deepseek-v4.1-flash-eco` are billed by those aggregators: the same red/green peak pill on DeepSeek's clock, with the billing route named in the details (aggregator prices may differ).

## Setup

Requires Paseo 0.18.0 or later. There is nothing to configure: no account, token or external tool. The pill appears above the composer by itself once an agent runs a DeepSeek model.

Settings → Plugins → DeepSeek peak pricing opens with the current direct-rate state, then one choice:

- **Only when DeepSeek bills double** (default): the pill appears while DeepSeek's clock is at peak on every route, so an absent pill means cheap on the DeepSeek clock.
- **Always, red or green**: also shows the off-peak state and the next peak start.
- **Never**: no pill.

Settings also offers a UTC/local/both clock for window times, a model-selector checker, and a live list of DeepSeek agents on this host. Tapping the pill shows peak/off-peak times in your local time, who bills the model, both peak and off-peak prices (including cache-hit input), and — in a draft — a rough estimate of the typed prompt's input cost on direct routes.

## Data and limits

- The plugin reads only the clock, the model selector of the agent and its own setting. It reads no files, opens no network connection, and uses no key.
- Paseo plugins cannot hold back a send, so the pill reports prices and does not confirm anything before a prompt goes out.
- Windows are compiled in. DeepSeek has changed its windows before, and a change needs a plugin update. There is no holiday calendar, so a weekday holiday still follows the weekday windows.
- The price table covers the Flash and Pro families. Other DeepSeek model ids get the window and its end without the prices.
