# QuietCue
A microphone-free rehearsal teleprompter. Take a pause without watching your script disappear. Its two counters show the distance between a steady timer and a prompt that waits for visible speech activity. Neither measures actual reading performance.

## Try the pause in ten seconds

Open [public/index.html](public/index.html) directly in a modern browser. Select **Start demo**. During the first pause the two bars separate. The highlighted word stops, then continues from the same place. This mode uses a **scripted signal**. Manual pace and script editing work offline too. Left and right move by cue. Space controls playback away from other buttons. F enters focus mode. Escape returns.

## Use real SmartSpectra signals

Use Windows x64 with Node 24 for the verified native import path. For additional platform notes, see [Integration](INTEGRATION.md). The package contains no SDK binaries or access credentials. On a private computer, review the [camera notice](presage-terms.html), [provider policy](https://presagetech.com/legal/privacy-policy) and [developer portal](https://physiology.presagetech.com/auth/register). Check remaining credits before live use. No paid upgrade is needed for the demo.

In PowerShell, from this folder, run

~~~powershell
npm install --ignore-scripts --fetch-timeout=600000
npm test
node verify-sdk.mjs
.\Start-Live.ps1
~~~

The launcher prompts privately. Never paste a key into the browser or a recording. For a shell without PowerShell scripts, use the instructions in [Integration](INTEGRATION.md). After the host is ready, open [the studio](http://127.0.0.1:4173/). **Connect camera** opens the consent screen. Only an adult alone in frame should consent and start. The host uses the default desktop camera. The browser cannot open a microphone or camera here. **Start** advances the script during visible speech. **Stop camera** ends capture. Pausing the prompt leaves the camera active. Stop it explicitly and close the host when finished.

For an optional silent recording, use [the recording address](http://127.0.0.1:4173/?record=1) and follow the [tab recording guide](capture/README.md). Capture the source label, changing talking flag, a pause, recovery and stopping the camera. Review locally before any sharing. Opening another tab stops the session.

## How it works

The SDK adapter requests TALKING and BLINKING only. The host decodes stable samples from the face metric. It holds on missing data and closes after a reported second face. A blink provides a visible secondary check and never moves the cue. The browser waits for 160 ms of consistent talking or 260 ms of silence before switching. A stale flag expires at the host after 600 ms, checked at 100 ms intervals. The page has an independent 700 ms limit. A delayed frame advances the counters by at most 160 ms.

The highlighted word is a timing guide. Silent mouth movement may advance it. Lighting, camera angle and facial movement can affect detection. Manual pace and cue controls remain available. This is a rehearsal aid with no medical purpose.

Scripts stay in tab memory. The host never stores frames or saves a signal log. Recording is a separate, explicit opt-in and can include every visible word and flag. SDK authentication, usage, model delivery and automatic AI Insights are governed by Presage. See the full notice for disclosure and retention. The optional telemetry setting is disabled.

## Reproducibility

The 29 local tests cover timing and stale signals, stream consent, origin checks, shutdown, decoding fixtures, wrong-tab refusal and recorder state. The real Windows SDK can decode a synthetic protobuf without a key or camera. A user must still validate live sensing and native device release on their hardware. The simulated demo cannot establish camera performance.

AI assistance was used for design, implementation, test generation and review. The SmartSpectra SDK remains under its own terms.
