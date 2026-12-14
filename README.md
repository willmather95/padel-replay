# Padel Replay

## [Open Padel Replay on your phone or computer](https://willmather95.github.io/padel-replay/)

Watch your own shot in slow motion. Your video stays on your device. No account or download needed.

1. Tap **Choose my video**. Pick a short clip that shows you and the other player.
2. Pause when your racket touches the ball. Tap **I hit here**.
3. Pause when they hit it back. Tap **They hit here**.

Replay the time between the two hits. Look at your feet when the other player hits back. Choose what you see for a practice tip.

[![Example of a player reviewing the 1.30 seconds between two hits](replay.png)](https://willmather95.github.io/padel-replay/)

*Example from a real rally. "Still running" is selected here. You mark the hits and judge your own footwork. The app does not automatically score your swing.*

<details>
<summary>Compare two shots, zoom in or save a picture</summary>

Choose **Compare two clips**. The drawings show how the controls work. They disappear when you pick a video.

1. Pick one or two short, steady clips. A phone recording works. Keep your shoes, racket and the opponent in view. H.264 MP4 is a good starting point.
2. Open clip A. Drag its slider to racket contact and choose **Set hit**. The small minus and plus buttons move by 1/60 second. The actual frame depends on the video and browser.
3. Find the opponent's next contact and choose **Set reply**. Repeat for B. You can also load the same rally twice and mark two different shots.
4. Use **Crop** and tap two opposite corners to isolate a player. **Pin foot** takes you to your hit so you can tap a shoe. The gold ring stays at that spot. **Full frame** brings the rest of the court back into view.
5. Scrub together around contact or play in slow motion. **Their hit** jumps each clip to its own reply. **To reply** is the time between your two marks. Try **Contact ghost** to see where you started. **Save still** downloads a PNG of the views currently shown.

Get permission before sharing footage.

</details>

<details>
<summary>Use the viewer offline</summary>

[Download the ZIP](https://github.com/willmather95/padel-replay/archive/refs/heads/main.zip), unzip it and open `index.html` in a desktop browser. Refreshing the page clears your session.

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

Open the HTML file directly to work on the viewer. Run the logic checks with `node --test test.mjs` on Node 20+ and check the helper with `swiftc -typecheck track.swift` on a Mac. For a manual test, mark two different reply intervals, verify **Their hit**, switch back to **Contact**, save a still and reset. Check that a broken clip gives an error. Keep recordings and pose files out of commits and issues.

</details>

[MIT license for the code](LICENSE). The example photograph is separate from the code license.
