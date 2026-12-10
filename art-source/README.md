# Art source

`reference-three-species.png`: licensed stock illustration supplied by the author (top shrimp,
middle lobster (red), bottom crayfish (blue)). This is the art itself: at load time
`src/art/cutout.js` keys out the white background and cuts the image into anatomical part
sprites using the masks and pivots in `src/art/species.js`. The build embeds it as a data: URL.
The file is never modified. Generated output (screenshots, galleries) goes elsewhere, never in
this folder.
