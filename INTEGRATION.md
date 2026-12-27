# QuietCue · Local SmartSpectra integration

## Start with the camera off

Use Node.js 20 or newer. Run commands from the folder that contains `host.mjs` and the frontend's `public/index.html`.

```sh
node --test tests/host.test.mjs tests/signals.test.mjs
node host.mjs --public ./public --port 4173 --synthetic
```

Open [QuietCue on this computer](http://127.0.0.1:4173/). This mode never reads the API key, imports the native library or opens a camera. Its test endpoint generates a deterministic twelve-second cycle. The app’s Guided demo uses a separate, built-in 24-second sequence with three pauses and works offline.

Stop the host with Ctrl+C before changing modes.

## Check the official binding without starting a session

Use Windows x64, Apple Silicon macOS, or Linux x64/arm64 with glibc 2.35 or later. The official package installs native runtimes for several platforms, so allow time for a large download. The Windows binding is verified with Node 24.

```sh
npm install --ignore-scripts --fetch-timeout=600000
node verify-sdk.mjs
```

With pnpm use `pnpm install --ignore-scripts --fetch-timeout=600000`. The verifier imports the real binding, checks the expected API surface and decodes a synthetic protobuf with the vendor's exact message definitions. It does not create a session or inspect a camera. A pass verifies package loading and message compatibility. It cannot verify your account, camera or signal quality.

## Live use by one consenting adult

1. Review the [vendor terms](https://presagetech.com/legal/terms-of-service), [SDK privacy policy](https://presagetech.com/legal/privacy-policy) and [trial information](https://presagetech.com/smartspectra-sdk). Register at the [Presage developer portal](https://physiology.presagetech.com/auth/register) if needed. A developer API key is required for live use. Check the available trial credits in the portal.
2. Open a private terminal. Keep the key out of the repository, command history, video, browser and any transcript. This host reads `PRESAGE_API_KEY` only after a local start request. It does not parse a dotfile.
3. In PowerShell 7, run the following commands. The second line starts a live-capable host. Camera capture begins only when you consent and start inside the app. Ctrl+C stops the host and the final block removes the key from this shell.

```powershell
$env:PRESAGE_API_KEY = Read-Host 'Presage developer key' -MaskInput
try { node host.mjs --public ./public --port 4173 } finally { Remove-Item Env:PRESAGE_API_KEY -ErrorAction SilentlyContinue }
```

In Bash, use a fresh shell.

```bash
read -rsp 'Presage developer key ' PRESAGE_API_KEY
export PRESAGE_API_KEY
node host.mjs --public ./public --port 4173
unset PRESAGE_API_KEY
```

4. Open [the local app](http://127.0.0.1:4173/). Read [the local camera notice](http://127.0.0.1:4173/presage-terms.html). Stay alone in frame. If the system requests camera permission, the process requesting access is desktop Node. The browser has camera and microphone capture disabled. Use the dedicated stop control at any time.
5. Keep your face centered and well lit. Check speaking onset, silence, a deliberate blink pair, movement out of frame, recovery, stop and restart. Confirm the camera indicator goes out on stop. If it stays on, close the host and check other apps. Detection can be inaccurate. Always provide manual movement.
6. For a contest demonstration, use a public code repository and a genuine live recording with permission. Show the actual Presage source indicator, changing flags, matching actions, consent and stop sequence. A synthetic recording does not demonstrate live sensing. Keep keys, private scripts, device identifiers, and bystanders out of the recording.

## Interface

Serve frontend files from a dedicated directory. Include JavaScript through same-origin module scripts. The browser connector is served by the host at `/presage-client.js`. Present the source before consent, never start on page load, and clear any cached UI signals on stop, error or pause.

```js
import {createPresage, getPresageMode} from '/presage-client.js';

const source = await getPresageMode();
const live = createPresage({
  onStatus(event) {
    document.dispatchEvent(new CustomEvent('quietcue-status', {detail:event}));
  },
  onSignal(event) {
    document.dispatchEvent(new CustomEvent('quietcue-signal', {detail:event}));
  }
});

// Call this from a deliberate user action after the consent notice is visible.
export function begin(confirmedAdultConsent) {
  return live.start({consent:confirmedAdultConsent === true});
}
export function stop() { live.stop(); }
export function dispose() { live.destroy(); }
export {source};
```

`start()` resolves to a boolean indicating that the stream opened. Wait for the `ready` state and a fresh flag before moving the script. Status and data objects share `source`, either `presage` or `synthetic`.

| Event | Fields | Consumer behavior |
| --- | --- | --- |
| Status | `state`, `message` | States are `starting`, `waiting`, `ready`, `paused`, `error`, `stopped`. Use the final two to release UI session state. |
| Signal | `tMs`, `talking`, `blinking` | Elapsed arrival time in milliseconds. Flags are true, false or null. Treat null as unavailable. Never count it as silence, a blink or an open eye. |

The adapter uses only `MetricType.BLINKING` and `MetricType.TALKING`. It reads stable samples from `decodeMetrics(buffer).face`, preserves each change within a batch and ignores old or duplicate timestamps. Samples expire after 600 ms, checked every 100 ms. Timestamped values are per signal. The host does not infer words or breathing. Facial movement can trigger a false positive. Keep a manual override.

## Boundaries

- The host binds to IPv4 loopback, filters host and origin, accepts a single same-origin JSON stream and rejects starts without explicit consent. Run on a trusted single-user machine with trusted frontend files. A local program running as the same user could imitate a browser request. Do not expose this host to a network or put it behind a public proxy.
- Only derived booleans, elapsed time and predefined status text cross from Node to the page. No video, raw native error messages or credentials are forwarded. Signal state remains in memory and is discarded at teardown. The browser stops on hide or page exit. Reported multiple faces trigger shutdown. A twenty-minute session cap prevents indefinite use.
- The host explicitly disables SDK telemetry and accumulated output. It supplies no prompt and makes no Insights call. Presage's [SDK privacy policy](https://presagetech.com/legal/privacy-policy) describes separate automatic Insights processing. See `presage-terms.html` for consent, data sharing, retention and deletion. Do not describe live mode as offline.
- SmartSpectra is proprietary. The [SDK license](https://github.com/Presage-Security/SmartSpectra/blob/main/LICENSE) and [developer terms](https://presagetech.com/legal/terms-of-service) govern the dependency. QuietCue distributes integration code and a package reference. Keep native binaries and dependency caches out of the project archive.

## References

[Official Node quickstart](https://github.com/Presage-Security/SmartSpectra/blob/main/nodejs/README.md) · [Signal types](https://github.com/Presage-Security/SmartSpectra/blob/main/docs/data-types.md) · [Model limitations](https://github.com/Presage-Security/SmartSpectra/blob/main/docs/model-cards-and-limitations.md) · [Telemetry controls](https://github.com/Presage-Security/SmartSpectra/blob/main/docs/telemetry-and-privacy.md) · [DEV challenge](https://dev.to/challenges/presage-2026-12-09)
