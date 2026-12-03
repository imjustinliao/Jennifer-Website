# Share card

The link preview shown when someone shares the site: `assets/share/card.jpg` (1200×630),
`assets/share/card.mp4` (a 5-second loop that iMessage plays in the bubble), plus
`assets/img/apple-touch-icon.png` (180×180) and `assets/img/favicon-32.png`.
The tags that point at them are in the link-preview block at the top of `index.html`.

## Regenerate

1. Start the site (`python3 dev.py`) and the frame receiver. Write frames **outside** the
   project, because dev.py reloads every open page when a `.png` in the project changes:

   ```bash
   python3 tools/share-card/receive.py --out /tmp/share-card-frames
   ```

2. Open http://localhost:5173/tools/share-card/render.html and run this in the console.
   It takes a few seconds:

   ```js
   await SC.ready
   await SC.renderFrames()     // 150 frames, frame-0000.png … frame-0149.png
   await SC.saveStill()        // card.png (the frame at t = 0)
   await SC.saveIcons()        // apple-touch-icon.png, favicon-32.png
   ```

   `SC.draw(t)` previews any moment of the loop. Fonts load from Google Fonts like on the site.
   The page ignores live reload so a render can't be cut short. Reload it yourself after edits.

3. Encode and copy into place (run from the project folder; stop the receiver after):

   ```bash
   F=/tmp/share-card-frames
   ffmpeg -y -framerate 30 -i $F/frame-%04d.png \
     -vf "scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int,format=yuv420p,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv" \
     -c:v libx264 -preset veryslow -crf 16 -profile:v high -level:v 4.0 -x264-params aq-mode=3 \
     -movflags +faststart -an assets/share/card.mp4
   sips -s format jpeg -s formatOptions 90 $F/card.png --out assets/share/card.jpg
   ffmpeg -y -i $F/apple-touch-icon.png -pix_fmt rgb24 assets/img/apple-touch-icon.png
   cp $F/favicon-32.png assets/img/favicon-32.png
   ```

4. Bump `?v=1` on the image and video URLs in `index.html`. Apps cache previews by URL.

## Rules the design follows

- **Seamless loop.** Every motion is a sine of the loop phase (2π·t/5s): clouds sway, sparkles
  twinkle once or twice per loop, the moon glow breathes once, and the shimmer crosses the
  name in the middle of the loop. So the frame at t = 5s is identical to t = 0.
- **Square-safe.** The portrait and name fit in the centered 630×630 square, because some apps
  crop to a small square thumbnail.
- **Size.** Keep the JPG well under 300 KB (WhatsApp is picky; its docs say under 600 KB) and the MP4 small.
  iMessage caps the image, icon and video together at 10 MB.
