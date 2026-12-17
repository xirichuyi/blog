// The site's fonts, served from its own assets instead of Google Fonts (which
// stalls or fails in mainland China). Each family is split by unicode-range,
// so a page downloads only the slices holding the characters it shows, and the
// variable files carry every weight in one set of slices. Chinese body text
// uses the reader's own system font: a second Chinese family cost a megabyte
// on a first visit, so only the serif of the headings is downloaded.
import '@fontsource-variable/bricolage-grotesque/standard.css'
import '@fontsource-variable/noto-serif-sc/wght.css'
import '@fontsource-variable/fira-code/wght.css'
