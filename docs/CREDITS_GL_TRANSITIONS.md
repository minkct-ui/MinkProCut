# Ghi công — chuyển cảnh từ gl-transitions

Gói **“Chuyển cảnh cộng đồng (gl-transitions)”** (`web/store/packs/gltrans.json`, tiền tố `gt_`) gồm 120 shader lấy từ dự án mã nguồn mở
**gl-transitions** — https://github.com/gl-transitions/gl-transitions — do nhiều tác giả đóng góp, giấy phép **MIT** (một số tệp BSD 2/3 điều khoản).
Tệp gốc để nguyên (kể cả dòng `Author` / `License`) trong `tools/store/gl/`; `tools/store/gl_d.py` chỉ **chuyển định dạng** khi tạo gói:
`uniform float/int/bool` → thanh trượt, `uniform vec3/vec4 …colour` → ô màu, các `uniform` còn lại → hằng số theo giá trị mặc định;
`ratio` → tỉ lệ khung. Tệp cần texture ngoài (`displacement`, `luma`) hoặc tự khai báo `ratio` được bỏ qua.

| Id | Tên | Tác giả | Giấy phép | Tệp gốc |
|---|---|---|---|---|
| `gt_advancedmosaic` | Advanced Mosaic | Sergey Kosarevsky | MIT | `AdvancedMosaic.glsl` |
| `gt_angular` | Angular | Fernando Kuteken | MIT | `angular.glsl` |
| `gt_blockdissolve` | Block Dissolve | nwoeanhinnogaehr | MIT | `BlockDissolve.glsl` |
| `gt_bookflip` | Book Flip | hong | MIT | `BookFlip.glsl` |
| `gt_bounce` | Bounce | Adrian Purser | MIT | `Bounce.glsl` |
| `gt_bowtiehorizontal` | Bow Tie Horizontal | huynx | MIT | `BowTieHorizontal.glsl` |
| `gt_bowtievertical` | Bow Tie Vertical | huynx | MIT | `BowTieVertical.glsl` |
| `gt_bowtiewithparameter` | Bow Tie With Parameter | KMojek | MIT | `BowTieWithParameter.glsl` |
| `gt_box` | Box | lql | MIT | `Box.glsl` |
| `gt_burn` | Burn | gre | MIT | `burn.glsl` |
| `gt_burn0` | Burn0 | liubailin2020@gmail.com | MIT | `burn0.glsl` |
| `gt_butterflywavescrawler` | Butterfly Wave Scrawler | mandubian | MIT | `ButterflyWaveScrawler.glsl` |
| `gt_cannabisleaf` | Cannabisleaf | @Flexi23 | MIT | `cannabisleaf.glsl` |
| `gt_chessboard` | Chessboard | lql | MIT | `chessboard.glsl` |
| `gt_circle` | Circle | Fernando Kuteken | MIT | `circle.glsl` |
| `gt_circlecrop` | Circle Crop | fkuteken | MIT | `CircleCrop.glsl` |
| `gt_circleopen` | Circleopen | gre | MIT | `circleopen.glsl` |
| `gt_colorphase` | Colorphase | gre | MIT | `colorphase.glsl` |
| `gt_colourdistance` | Colour Distance | P-Seebauer | MIT | `ColourDistance.glsl` |
| `gt_coordfromin` | Coord-from-in | haiyoucuv | MIT | `coord-from-in.glsl` |
| `gt_crazyparametricfun` | Crazy Parametric Fun | mandubian | MIT | `CrazyParametricFun.glsl` |
| `gt_crosszoom` | Cross Zoom | rectalogic | MIT | `CrossZoom.glsl` |
| `gt_crosshatch` | Crosshatch | pthrasher | MIT | `crosshatch.glsl` |
| `gt_crosswarp` | Crosswarp | Eke Péter <peterekepeter@gmail.com> | MIT | `crosswarp.glsl` |
| `gt_cube` | Cube | gre | MIT | `cube.glsl` |
| `gt_defocusblur` | Defocus Blur | Sergey Kosarevsky | MIT | `DefocusBlur.glsl` |
| `gt_directional` | Directional | Gaëtan Renaudeau | MIT | `Directional.glsl` |
| `gt_directionalscaled` | Directional Scaled | Thibaut Foussard | MIT | `DirectionalScaled.glsl` |
| `gt_directionaleasing` | Directional-easing | Max Plotnikov | MIT | `directional-easing.glsl` |
| `gt_directionalwarp` | Directionalwarp | pschroen | MIT | `directionalwarp.glsl` |
| `gt_directionalwipe` | Directionalwipe | gre | MIT | `directionalwipe.glsl` |
| `gt_dissolve` | Dissolve | hjm1fb | MIT | `dissolve.glsl` |
| `gt_doomscreentransition` | Doom Screen Transition | Zeh Fernando | MIT | `DoomScreenTransition.glsl` |
| `gt_doorway` | Doorway | gre | MIT | `doorway.glsl` |
| `gt_dreamy` | Dreamy | mikolalysenko | MIT | `Dreamy.glsl` |
| `gt_dreamyzoom` | Dreamy Zoom | Zeh Fernando | MIT | `DreamyZoom.glsl` |
| `gt_dropzoneflicker` | Drop Zone Flicker | bread | MIT | `Drop_Zone_Flicker.glsl` |
| `gt_edgetransition` | Edge Transition | Woohyun Kim | MIT | `EdgeTransition.glsl` |
| `gt_fade` | Fade | gre | MIT | `fade.glsl` |
| `gt_fadecolor` | Fadecolor | gre | MIT | `fadecolor.glsl` |
| `gt_fadegrayscale` | Fadegrayscale | gre | MIT | `fadegrayscale.glsl` |
| `gt_filmburn` | Film Burn | Anastasia Dunbar | MIT | `FilmBurn.glsl` |
| `gt_flyeye` | Flyeye | gre | MIT | `flyeye.glsl` |
| `gt_fold` | Fold | nwoeanhinnogaehr | MIT | `Fold.glsl` |
| `gt_fragment` | Fragment | lbl | MIT | `fragment.glsl` |
| `gt_glitchdisplace` | Glitch Displace | Matt DesLauriers | MIT | `GlitchDisplace.glsl` |
| `gt_glitchmemories` | Glitch Memories | Gunnar Roth | MIT | `GlitchMemories.glsl` |
| `gt_gridflip` | Grid Flip | TimDonselaar | MIT | `GridFlip.glsl` |
| `gt_heart` | Heart | gre | MIT | `heart.glsl` |
| `gt_hexagonalize` | Hexagonalize | Fernando Kuteken | MIT | `hexagonalize.glsl` |
| `gt_horizontalclose` | Horizontal Close | martiniti | MIT | `HorizontalClose.glsl` |
| `gt_horizontalopen` | Horizontal Open | martiniti | MIT | `HorizontalOpen.glsl` |
| `gt_hsvfade` | HSVfade | nwoeanhinnogaehr | MIT | `HSVfade.glsl` |
| `gt_invertedpagecurl` | Inverted Page Curl | Hewlett-Packard | BSD 3 Clause | `InvertedPageCurl.glsl` |
| `gt_kaleidoscope` | Kaleidoscope | nwoeanhinnogaehr | MIT | `kaleidoscope.glsl` |
| `gt_leftright` | Left Right | zhmy | MIT | `LeftRight.glsl` |
| `gt_linearblur` | Linear Blur | gre | MIT | `LinearBlur.glsl` |
| `gt_luminancemelt` | Luminance melt | 0gust1 | MIT | `luminance_melt.glsl` |
| `gt_morph` | Morph | paniq | MIT | `morph.glsl` |
| `gt_mosaic` | Mosaic | Xaychru | MIT | `Mosaic.glsl` |
| `gt_mosaictransition` | Mosaic transition | YueDev | MIT | `mosaic_transition.glsl` |
| `gt_multiplyblend` | Multiply blend | Fernando Kuteken | MIT | `multiply_blend.glsl` |
| `gt_oldtvlostsignal` | Old tv lost signal | mernking (gitlab.com/Godswork) | MIT | `old_tv_lost_signal.glsl` |
| `gt_overexposure` | Overexposure | Ben Zhang | MIT | `Overexposure.glsl` |
| `gt_parametricglitch` | Parametric glitch | Yoni Maltsman @friendlyspinach | MIT | `parametric_glitch.glsl` |
| `gt_perlin` | Perlin | Rich Harris | MIT | `perlin.glsl` |
| `gt_pinwheel` | Pinwheel | Mr Speaker | MIT | `pinwheel.glsl` |
| `gt_pixelize` | Pixelize | gre | MIT | `pixelize.glsl` |
| `gt_polarfunction` | Polar function | Fernando Kuteken | MIT | `polar_function.glsl` |
| `gt_polkadotscurtain` | Polka Dots Curtain | bobylito | MIT | `PolkaDotsCurtain.glsl` |
| `gt_powerkaleido` | Power Kaleido | Boundless | MIT | `powerKaleido.glsl` |
| `gt_puzzleright` | Puzzle Right | JustKirillS | MIT | `PuzzleRight.glsl` |
| `gt_radial` | Radial | Xaychru | MIT | `Radial.glsl` |
| `gt_randomnoisex` | Random Noisex | towrabbit | MIT | `randomNoisex.glsl` |
| `gt_randomsquares` | Randomsquares | gre | MIT | `randomsquares.glsl` |
| `gt_rectangle` | Rectangle | martiniti | MIT | `Rectangle.glsl` |
| `gt_rectanglecrop` | Rectangle Crop | martiniti | MIT | `RectangleCrop.glsl` |
| `gt_revolveleft` | Revolve Left | bread | MIT | `Revolve_Left.glsl` |
| `gt_ripple` | Ripple | gre | MIT | `ripple.glsl` |
| `gt_rolls` | Rolls | Mark Craig | MIT | `Rolls.glsl` |
| `gt_rotatescalefade` | Rotate scale fade | Fernando Kuteken | MIT | `rotate_scale_fade.glsl` |
| `gt_rotatescalevanish` | Rotate Scale Vanish | Mark Craig | MIT | `RotateScaleVanish.glsl` |
| `gt_rotatetransition` | Rotate Transition | haiyoucuv | MIT | `rotateTransition.glsl` |
| `gt_scalein` | Scale-in | haiyoucuv | MIT | `scale-in.glsl` |
| `gt_simpleflip` | Simple Flip | nwoeanhinnogaehr | MIT | `SimpleFlip.glsl` |
| `gt_simplezoom` | Simple Zoom | 0gust1 | MIT | `SimpleZoom.glsl` |
| `gt_simplezoomout` | Simple Zoom Out | Tianshuo | MIT | `SimpleZoomOut.glsl` |
| `gt_slides` | Slides | Mark Craig | MIT | `Slides.glsl` |
| `gt_splitslideinhorizontal` | Split Slide In Horizontal | OllyOllyOlly | MIT | `splitSlideInHorizontal.glsl` |
| `gt_splitslideinouthorizontal` | Split Slide In Out Horizontal | OllyOllyOlly | MIT | `splitSlideInOutHorizontal.glsl` |
| `gt_splitslideinoutvertical` | Split Slide In Out Vertical | OllyOllyOlly | MIT | `splitSlideInOutVertical.glsl` |
| `gt_splitslideinvertical` | Split Slide In Vertical | OllyOllyOlly | MIT | `splitSlideInVertical.glsl` |
| `gt_splitslideouthorizontal` | Split Slide Out Horizontal | OllyOllyOlly | MIT | `splitSlideOutHorizontal.glsl` |
| `gt_splitslideoutvertical` | Split Slide Out Vertical | OllyOllyOlly | MIT | `splitSlideOutVertical.glsl` |
| `gt_squareswire` | Squareswire | gre | MIT | `squareswire.glsl` |
| `gt_squeeze` | Squeeze | gre | MIT | `squeeze.glsl` |
| `gt_starwipe` | Star Wipe | Ben Lucas | MIT | `StarWipe.glsl` |
| `gt_staticfade` | Static Fade | Ben Lucas | MIT | `StaticFade.glsl` |
| `gt_staticwipe` | Static wipe | Ben Lucas | MIT | `static_wipe.glsl` |
| `gt_stripdatamoshglitch` | Strip Datamosh Glitch | bread | MIT | `StripDatamoshGlitch.glsl` |
| `gt_swap` | Swap | gre | MIT | `swap.glsl` |
| `gt_swirl` | Swirl | Sergey Kosarevsky | MIT | `Swirl.glsl` |
| `gt_tangentmotionblur` | Tangent Motion Blur | chenkai | MIT | `tangentMotionBlur.glsl` |
| `gt_tileswave` | Tiles Wave | numb3r23 | MIT | `TilesWave.glsl` |
| `gt_topbottom` | Top Bottom | zhmy | MIT | `TopBottom.glsl` |
| `gt_tvstatic` | TVStatic | Brandon Anzaldi | MIT | `TVStatic.glsl` |
| `gt_verticalclose` | Vertical Close | martiniti | MIT | `VerticalClose.glsl` |
| `gt_verticalopen` | Vertical Open | martiniti | MIT | `VerticalOpen.glsl` |
| `gt_waterdrop` | Water Drop | Paweł Płóciennik | MIT | `WaterDrop.glsl` |
| `gt_wind` | Wind | gre | MIT | `wind.glsl` |
| `gt_windowblinds` | Windowblinds | Fabien Benetou | MIT | `windowblinds.glsl` |
| `gt_windowslice` | Windowslice | gre | MIT | `windowslice.glsl` |
| `gt_wipedown` | Wipe Down | Jake Nelson | MIT | `wipeDown.glsl` |
| `gt_wipeleft` | Wipe Left | Jake Nelson | MIT | `wipeLeft.glsl` |
| `gt_wiperight` | Wipe Right | Jake Nelson | MIT | `wipeRight.glsl` |
| `gt_wipeup` | Wipe Up | Jake Nelson | MIT | `wipeUp.glsl` |
| `gt_xaxistranslation` | X axis translation | lizhongjian | MIT | `x_axis_translation.glsl` |
| `gt_zoomincircles` | Zoom In Circles | dycm8009 | MIT | `ZoomInCircles.glsl` |
| `gt_zoominout` | Zoom In Out | OllyOllyOlly | MIT | `zoomInOut.glsl` |
| `gt_zoomleftwipe` | Zoom Left Wipe | Handk | MIT | `ZoomLeftWipe.glsl` |

## Văn bản giấy phép MIT của dự án gl-transitions

```
MIT License

Copyright (c) 2017-present gl-transitions contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

Note: Individual transitions in the transitions/ directory may have their own
license specified in their file header comments. When no license is specified,
the transition is covered by this MIT license.
```
