# Storyboards

One JSON file per video. `steps.mjs` checks every key before anything records.

```json
{
 "name": "add-a-note",
 "title": "Add a note",
 "subtitle": "FLG CRM",
 "mode": "walkthrough",
 "start": "/objects/households",
 "brand": {"accent": "#b8893b", "ink": "#121416", "font": "Manrope",
           "fontCss": "https://fonts.googleapis.com/css2?family=Manrope:wght@400;600;700;800&display=swap",
           "logo": "flg-logo.png"},
 "before": [
  {"click": {"role": "button", "name": "Continue"}},
  {"click": {"role": "button", "name": "Sign in"}},
  {"see": {"role": "link", "name": "Households"}},
  {"goto": "/objects/households"},
  {"click": {"role": "button", "name": "Close banner"}, "optional": true}
 ],
 "lines": [
  {"step": "1 · Open the household", "say": "To add a note, open the household from the Households list.",
   "do": [{"click": {"text": "Strosin, Wellington", "exact": true}, "force": true}]},
  {"step": "2 · New note", "say": "On the Notes tab, click New note.",
   "do": [{"click": {"role": "button", "name": "New note"}}]}
 ],
 "end": {"title": "Start free", "subtitle": "trybobb.com"}
}
```

| Key | Meaning |
|---|---|
| `name` | File-safe slug; the mp4 is `<name>.mp4`. |
| `title`, `subtitle` | Title card (2.6 s) before the recording. |
| `mode` | `walkthrough` or `sales`; sets the length check. |
| `start` | Path the recording opens on. |
| `brand` | Overrides `tools/look.json`: `accent`, `ink`, `font`, `fontCss`, `logo` (path relative to the board). |
| `before` | Actions run before recording (sign in, dismiss banners). Not in the video. Ends on `start` or the recorder goes there. |
| `lines[].say` | Spoken words (write numbers as words). |
| `lines[].caption` | Shown words when they differ from `say` (`$50` for "fifty dollars"). |
| `lines[].step` | Step label pill above the window, from this line until the next `step`. |
| `lines[].do` | Actions for this line, in order, while the voice plays. |
| `end` | Optional end card (3.4 s): sales offer or call to action. |
| `voice` | Optional `{"model", "voice"}` override; default Eric on Eleven v4 Turbo. |
| `allowHosts` | Extra hosts the recording browser may reach (default: loopback only). |

## Actions

| Action | Example | Notes |
|---|---|---|
| `goto` | `{"goto": "/objects/tasks"}` | Full navigation. |
| `click` | `{"click": T, "force": true, "optional": true}` | Glides, rings, clicks. Stops the run if covered for 8 s unless `force`. `optional` skips it when not visible. |
| `type` | `{"type": T, "text": "…", "delay": 55, "clear": true}` | Clicks T then types key by key (with key sounds). `"type": "focused"` types into the focused field. |
| `press` | `{"press": "Enter"}` | One key. |
| `point` | `{"point": T}` | Glide the cursor to T. |
| `select` | `{"select": T, "option": "Adult child"}` | Glide to a native `<select>` T and pick the option with that label. |
| `zoom` / `unzoom` | `{"zoom": T, "scale": 1.5}` | Centered zoom on T, then back. |
| `upload` | `{"upload": {"label": "CSV file"}, "file": "/abs/list.csv", "point": T}` | Sets the file on a file input (hidden ones too), no file picker. `point` glides the cursor to the visible button first. |
| `see` | `{"see": T}` | Wait until T shows, else stop. |
| `gone` | `{"gone": T}` | Wait until T is hidden (a toast). |
| `glide`, `wait`, `scroll` | `{"glide": [x, y]}`, `{"wait": 800}`, `{"scroll": 400}` | Viewport is 1440×900. |

A target `T` has one of `role` (+ `name`), `text`, `placeholder`, `label`, `css`; optional `exact`, `nth`, `last`, `in` (another target to search inside).
