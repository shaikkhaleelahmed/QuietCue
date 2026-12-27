# Make a silent QuietCue video on Windows

The optional recorder works in current desktop Edge on a trusted computer. It only runs at [the local recording address](http://127.0.0.1:4173/?record=1). The plain studio address keeps recording controls off.

1. Launch QuietCue in live-capable mode using the main guide. Keep your private terminal, key and account pages closed or out of the recording. Use the sample script and a single consenting adult. Keep other people out of view.
2. Open the recording address. Zoom so the pace comparison and lower status line are visible. Clear private material from the script and review the recording notice.
3. Select **Record tab** next to Privacy. Confirm consent to record the visible contents of the tab. Select **Choose this tab**, choose the current QuietCue tab in Edge, then share. The red Stop timer means recording has begun. Other tabs, windows, whole screens or extra tracks are rejected.
4. Select **Connect camera**. Review and accept the separate SmartSpectra notice only if you agree. Start the camera. Confirm that the status shows working live signals before starting your rehearsal.
5. Try a 45–75 second take. Show the visible speaking flag, speak for a few seconds, pause for three seconds, then resume. Keep the two pace bars visible. Show the number of words held back during the pause. Leave the live source label visible. A simulated take can check timing and layout, but cannot prove live integration.
6. Select **Stop camera** first. Then select the red **Stop** timer. Stopping recording alone does not stop an active camera. Recording also ends if you hide this tab, end browser sharing, or reach three minutes.
7. Review the silent clip, check that no private information appears, and choose **Download**. The format is MP4 where available, otherwise WebM. The clip stays in this tab's memory until discarded or the page closes. **Discard clip** clears that buffer. Delete any downloaded file separately to remove the saved copy.

The recorder never requests microphone or webcam input, reads SDK messages, uploads files, or publishes anything. The studio's separate camera session follows the SmartSpectra notice. A clip captures visible script text and status values. Anyone you later share it with can read them.

## Troubleshooting

If the browser refuses sharing, use an up-to-date desktop Edge or Chrome window, open the local HTTP address, and choose **This tab**. A browser that cannot verify the exact tab is unsupported. Do not select an entire desktop as a workaround. Restart a take if you switch tabs or lose live sensing.

## Verification

From the project folder run `node --test capture/recorder.test.mjs`. The optional `python -B capture/smoke.py` requires Playwright for Python and Windows Edge. It uses isolated, synthetic canvas frames and a stubbed chooser. It checks local encoding, preview, download, discard, focus mode and rejection paths. It does not test a real chooser or camera session.

The host must serve `/capture/recorder.js` from its allowlist and allow `media-src 'self' blob:` in its content policy. Load the module from the studio only on the local host. It mounts exclusively when the query string includes `record=1`.
