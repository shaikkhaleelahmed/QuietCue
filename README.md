# QuietCue
A microphone-free rehearsal teleprompter. Take a pause without watching your script disappear. Its two counters show the distance between a steady timer and a prompt that waits for visible speech activity.

**[Watch the 33-second live rehearsal](https://shaikkhaleelahmed.github.io/QuietCue/) · [Try the guided demo](https://shaikkhaleelahmed.github.io/QuietCue/public/index.html) · [Open the MP4](https://shaikkhaleelahmed.github.io/QuietCue/QuietCue-demo.mp4)**

At 00:13 the highlight holds on “A” in “A pause can be a very useful thing.” QuietCue stays at 16 while the timer advances to 23. Across the full 38-word take the timer reached 50. Both counters track script positions at 135 wpm. They cannot count or check what you said.

The filmed take uses a laptop camera with SmartSpectra. The title and closing results card were added afterwards. The closing figures come from the review screen. The current recorder holds its final frame for one second after disconnecting the camera so that the final counter update appears in new clips.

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

### Record a five-line demonstration

Open [Five lines](http://127.0.0.1:4173/take.html) after the local host starts. The first checkbox covers adult camera consent. The second separately opts into recording the script and indicators. Press **Start camera**. Wait for **Start reading** and follow the highlight. Pause for three seconds after “Especially the ones we say for the first time.” Continue with “A pause can be a very useful thing.” Watch the two counters move apart during the pause.

This view draws a 1600 × 900 canvas and records that canvas directly. No desktop sharing, camera images or audio enter the video. The counters start together on sustained speech. Both wait through missing data. The camera stops at the end, after 90 seconds, when you leave the tab or when you press **Stop camera** or Escape. A clip stays in browser memory until you start another take or close or reload the tab. **Save clip** downloads a local copy. Delete saved copies from your downloads when finished. No clip is uploaded.

To check the recorder without a camera, start the host with `node host.mjs --synthetic` and open the same Five lines address. The practice clip is labelled throughout. The full editable studio also offers a separate [tab recording option](capture/README.md).

## How it works

The SDK adapter requests TALKING and BLINKING only. The host decodes stable samples from the face metric. It holds on missing data and closes after a reported second face. A blink provides a visible secondary check and never moves the cue. The browser waits for 160 ms of consistent talking or 260 ms of silence before switching. A stale flag expires at the host after 600 ms, checked at 100 ms intervals. The page has an independent 700 ms limit. A delayed frame advances the counters by at most 160 ms.

The highlighted word is a timing guide. Silent mouth movement may advance it. Lighting, camera angle and facial movement can affect detection. Manual pace and cue controls remain available. This is a rehearsal aid with no medical purpose.

Scripts stay in tab memory. The host never stores frames or saves a signal log. Recording is a separate, explicit opt-in and can include every visible word and flag. SDK authentication, usage, model delivery and automatic AI Insights are governed by Presage. See the full notice for disclosure and retention. The optional telemetry setting is disabled.

## Reproducibility

The 30 local tests cover timing and stale signals, stream consent, origin checks, shutdown, decoding fixtures, native error reporting, wrong-tab refusal and recorder state. The Windows SDK can decode a synthetic protobuf without a key or camera. Use an actual camera to check live sensing and device release.

AI assistance was used for design, implementation, test generation and review. The SmartSpectra SDK remains under its own terms.
