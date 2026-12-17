# Padel Replay

## [Open Padel Replay on your phone or computer](https://willmather95.github.io/padel-replay/)

I wanted to hold the net. I reached the lob, but my next step took me farther away. Play the example to see the real footwork and the swing trace together, or [watch the 19-second demo](https://willmather95.github.io/padel-replay/demo.mp4).

| Tap a frame | What to look for |
| --- | --- |
| **Setup** | Watch the service line. Am I getting behind the ball in time to turn and move forward? |
| **Contact** | The gold ring marks my right shoe. It's already behind the service line. |
| **Follow-through** | Just 0.35 seconds later, my shoe lands even deeper. I get forward again, but first I have to brake. |

**My next-ball cue** is to turn as the lob goes up and decide at the service line. If I'm set, I can play a controlled overhead deep and follow it in. If I'm still retreating, I'd let this lob bounce and play it off the back glass. [The Padel School explains when to let a lob go](https://www.youtube.com/watch?v=ek9okvJqrn4).

A good test is whether you're balanced when your opponents hit back. One backward step on its own doesn't tell you that.

### Try your own shot

Your video stays on your device.

1. Tap **Choose my video**. Pick a shot, a rally or a full match.
2. Tap **Next hit** or **Previous hit** to jump to a mark. You can also drag the slider. Tap **Mark contact**.
3. Tap yourself and fit the box around your whole body. Keep other players outside the box. Tap **Analyze my shot**.

If the video takes a while to open, tap **Load preview**. You can cancel and pick another clip. On iPhone, if the video won't open from Photos, tap **Share** and **Save to Files** in Photos. Return to this page in Safari and select that copy. For a long match, you can also save a shorter copy around one shot.

### How to read the marks

**Automatic marks are suggestions (beta).** The app can miss shots, especially soft feeds and scoops. It can mark another player's shot or a bounce.

Gold means a likely hit or one you added. Gray means check it. **Next hit** visits both colors in time order.

Tap or drag near a mark to select it. Check the hit number. If the mark looks right, keep it. If it looks wrong, tap **Remove hit** or press Delete on the slider or hit controls. **Undo removal** puts the last one back. To add a missed hit, pause on it and tap **Add hit**. Leave at least 0.2 seconds between marks.

You can use the marks as soon as the sound check ends. They may move a little as the app checks the video. **Cancel** stops the check and keeps any marks you already see. If the download fails, choose **Find hits again**.

Use **−** and **+** until the ball meets the racket. Tap **Mark contact** to keep that moment.

### How hit finding works

The app reads the original sound in small pieces, even if the copy you watch is silent. It checks how fast a sound starts and fades, and which pitches stand out. It groups bursts less than a quarter of a second apart. Quiet taps can slip through. A shorter clip can get different marks because the volume changes during a match. The time left is an estimate for the current check.

For clips at least 90 seconds long, the app checks the frame rate first. At about 45 to 75 frames per second, it looks for a yellow ball changing direction near strong sounds. It checks the first and last thirds of the video. If only one end is clear, it uses that delay for the whole clip. If the delays differ by more than 60 milliseconds, it uses the smaller shift. Other moving objects can fool this check.

After a timing check, **Mark contact** can snap to a corrected mark within a tenth of a second. It can also snap to a mark you added. **Analyze my shot** checks wrist speed near a corrected mark. It can move contact by up to two frames at 60 frames per second. Use **Change contact**, then **−** or **+**, to set the frame yourself.

Select your hitting arm. Tap a frame to pause there and read the result. If the camera missed a joint, use the video to check it yourself.

Reviewing a lob? Open **Trying to hold the net after a lob?** Compare your shoes against a fixed line at contact and at the finish. Choose where you stepped for a tip to try. The tip uses your answer. The app doesn't infer court direction or measure momentum. This option needs a frame 0.35 seconds after the hit.

To see what changed between a winner and a miss, choose **Compare two clips**.

[![The interactive example shows a traced player swinging on a blue court. Open Padel Replay.](replay.png)](https://willmather95.github.io/padel-replay/)

The example pairs a silent crop of the court camera with a trace of the same 0.7 seconds. The ring stays at the shoe's position at contact. Pause, drag the slider or tap a frame to move both views together. The player is drawn from estimated positions, corrected by hand and animated between frames. The racket and ball were marked by hand for this example. On your own clip, you see your video with estimated joints. You choose the contact time.

<details>
<summary>What can I learn from the numbers?</summary>

After checking contact, the viewer requests up to 21 replay frames at 50 ms intervals across half a second on either side of your mark. Setup and finish are shortcuts to 350 ms before and after contact. A short clip can run out of frames. What you see depends on your browser and the recording's frame rate.

The table shows the angle at the elbow and knee on the selected side. A straight limb measures about 180° in the picture. Values round to the nearest five degrees. Camera position, motion blur, a hidden arm and a second player can all change a reading. Only compare similar views. Check the lines on the video. If they miss you, adjust the box or try a different clip.

The viewer hides joint estimates when it detects multiple poses or a joint falls below 70% visibility. A limb pointing straight at the camera can look tiny. The viewer withholds angles below 35° or with either projected segment shorter than 32% of the visible torso. These are conservative display rules, not medical thresholds. It cannot verify identity across frames or measure weight transfer. There is no technique score.

</details>

<details>
<summary>Which videos open?</summary>

The browser tries your original first. It can open a file even if the name or file type is wrong. If it needs help, Padel Replay makes a temporary copy on your device. Your original stays intact.

In local tests, Chrome and WebKit on a Mac opened these recordings, either directly or after conversion.

| Recording | Examples tested |
| --- | --- |
| Phones and cameras | iPhone and Android videos (MP4, MOV, M4V and 3GP), including HDR, portrait, 4K and slow motion |
| Screen recordings and web video | OBS recordings (MKV) and web videos (WebM and MP4) |
| Other cameras and older files | Camcorder files (.ts, .mts, .m2ts and .mpg), Flash video (.flv), AVI, MOV and Windows Media (.wmv) |

Support depends on your device. These tests did not cover Firefox or physical phones.

If your browser needs a video reader, it makes a copy without sound on your device. The long side of the copy fits within 1,920 pixels. Your original stays intact.

- **First video reader.** For videos over 90 seconds, pick a start and length. Start with 60 seconds around your shot. You can choose up to 3 minutes on phones and devices with less memory, or up to 10 minutes on other computers. When available, the preview shows the first frame you picked.
- **Second video reader.** For videos over 30 seconds or with no known length, choose up to 30 seconds. Later starts take longer because this reader works from the beginning. Times are approximate if the camera changed its frame rate. Some older files can look stretched. Check the original before relying on angles.

The second reader can hold two copies of the whole file in memory, even for a short selection. It skips files over 400 MB on phones and devices with less memory, or 900 MB on other computers. Smaller files can still run out of memory. Save a shorter copy around your shot in Photos or on your computer.

Tap **Cancel** to stop. You can also choose another file. The demo and view switches stay off until the clip opens or you stop.

</details>

<details>
<summary>Privacy and downloads</summary>

**Your video and its sound stay on your device.** Your browser downloads a tool to find hits. Some videos need a second tool to play. You can still watch a clip if the app can't read its sound.

The table shows how big each download is before compression.

| When needed | Download | Size | License |
| --- | --- | --- | --- |
| Finding hits and making a playable copy | [Mediabunny 1.66.8](https://www.npmjs.com/package/mediabunny/v/1.66.8) | 767,577 bytes | [MPL 2.0](https://mozilla.org/MPL/2.0/) |
| Additional video decoding | [@wasmpeg/cpu 1.0.1](https://www.npmjs.com/package/@wasmpeg/cpu/v/1.0.1), an FFmpeg build | 74,291 bytes of JavaScript and 7,495,968 bytes of WebAssembly | [LGPL 2.1 or later](https://www.gnu.org/licenses/old-licenses/lgpl-2.1.html) |

The libraries load separately from the app. The [wasmpeg source and build instructions](https://github.com/wasmpeg/wasmpeg/tree/v1.0.1) describe the CPU build. It only reads and decodes frames here. Your browser makes the copy with Mediabunny.

After you choose **Analyze my shot**, the browser downloads [MediaPipe Tasks Vision 1.4.0](https://www.npmjs.com/package/@mediapipe/tasks-vision/v/1.4.0) from jsDelivr and Google's [Pose Landmarker Full model](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker). The four files total about 24 MB. Each host receives a normal file request, including your IP address. The requests omit cookies and the referring page.

Your browser checks each file before it runs. The app checks the sound and a few frames on your device. It keeps the marks in memory. Reload the page to clear your review. You don't need an account. The app has no analytics and never uploads your video, sound or body positions.

</details>

<details>
<summary>Compare two shots, zoom in or save a picture</summary>

Choose **Compare two clips**. The drawings show how the controls work. They disappear when you pick a video.

1. Pick one or two short, steady clips. A phone recording works. Keep your shoes and racket in view. An MP4 is a good starting point.
2. Open clip A. Jump to a mark or drag its slider to racket contact and choose **Set hit**. This view uses the sound and your edits. Only **Analyze my shot** checks wrist speed. The small minus and plus buttons move by 1/60 second. The actual frame depends on the video and browser.
3. Repeat for B. Choose **Contact** and drag the shared slider to compare both swings. You can also open the same rally twice and mark two different shots.
4. Use **Crop** and tap two opposite corners to isolate a player. **Pin foot** takes you to your hit so you can tap a shoe. The gold ring stays at that spot. **Full frame** brings the rest of the court back into view.
5. Scrub together around contact or play in slow motion. If both shots came back, you can also mark the next hit in each clip with **Set reply**. **Their hit** jumps to those returns. Try **Contact ghost** to see where you started. **Save still** downloads a PNG of the views currently shown.

Get permission before sharing footage.

</details>

<details>
<summary>Use the viewer offline</summary>

[Download the ZIP](https://github.com/willmather95/padel-replay/archive/refs/heads/main.zip), unzip it and open `index.html` in a desktop browser. The example and manual controls work offline for videos your browser can play directly. Finding hits by sound and converting videos need the downloads listed above. Automatic pose estimates need the model files. If the download fails, you can still review the frames.

</details>

<details>
<summary>Optional joint tracking on a Mac</summary>

In **Compare two clips**, you can add estimated joint positions to your own footage.

The viewer works without this step. The helper uses Apple Vision and AVFoundation on macOS 13 or later with Swift 5.9 or later. Download [track.swift](track.swift) and run it in Terminal from its folder. Use a local MP4, M4V or MOV file.

Set your hit and crop around **one player** for the whole swing. Open **Optional pose tracking** in the viewer. It gives you the command for each clip. Replace the sample file path with your own, keeping quotes around paths with spaces. For example:

```sh
(set -C; swift track.swift "my rally.mp4" 2.35 0.20,0.15,0.35,0.80 > pose-A.json)
```

The arguments are the clip path, hit time in seconds, and optional left, top, width and height as fractions of the frame. The origin is the top left. The command refuses to overwrite an existing file. Use a fresh output name on every run, including after an error. Select **Load pose A** for the same clip. Re-run after changing the crop or hit time.

The helper samples up to 0.6 seconds on either side of the hit. It skips ambiguous frames and writes times, image geometry and estimated joints to JSON. The viewer hides joints below 0.55 confidence. Matching duration, crop and timing cannot prove file identity. Check the overlay, especially if hands cross or a leg is hidden. Even a confident estimate can land on the wrong shoe.

</details>

<details>
<summary>For developers</summary>

Open the HTML file directly to work on the viewer. Only on a local file or on `localhost`, add `?convert=2` to force Mediabunny or `?convert=3` to force the WebAssembly reader. These switches skip native playback and disable fallback so failures stay visible. Inspect the local video's `data-tier` attribute to confirm the path. Remove the switch to restore normal playback.

The first reader uses the video track's own timestamps. The second uses wasmpeg 1.0.1, which exposes a frame rate but no per-frame timestamps or pixel aspect ratio. When Mediabunny can read the track, the second reader uses its square-pixel dimensions and rotation. Otherwise the app warns about proportions. Coarse pointers or a reported device memory of 4 GB or less select the smaller limits. Both readers stop if the output crosses 192 MiB on those devices or 512 MiB elsewhere.

Converter downloads stop after 20 seconds without new bytes. The app checks the SHA-256 digest of each streamed file before it creates a worker. For a library update, verify the package and license, update the pinned URL and digest together with the page policy, then rerun the browser matrix and the tamper tests.

Run the logic checks with `node --test test.mjs` on Node 20+ and check the helper with `swiftc -typecheck track.swift` on a Mac. For a manual test, mark a shot, check the overlay against the clip, switch arms, check the two ends of a short clip and block the model request to test video-only replay. In the comparison tool, mark two different reply intervals, verify **Their hit**, switch back to **Contact**, save a still and reset. Check that a broken clip gives an error. Keep recordings and pose files out of commits and issues.

</details>

[MIT license for the code](LICENSE). Both videos, `demo.mp4` and `footwork.mp4`, are excluded from the code license. The external [MediaPipe runtime](https://github.com/google-ai-edge/mediapipe) and model are downloaded separately under their own terms.
