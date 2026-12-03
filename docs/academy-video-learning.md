# Advanced Video Learning System

## Direction
A focused Coursera-style workspace inside the existing navy-and-gold Academy. The video is the primary object, with a clear course playlist, concise progress feedback, and calm ivory surfaces. Controls use semantic tokens; the player uses the existing deep-primary surface in both themes.

## Architecture
- Reusable Academy video components own media controls, chapters, and playlists.
- Academy data hooks own signed media URLs, resume reads, throttled writes, and completion.
- Existing lesson records retain `video_url`; additive JSON settings hold chapters, subtitle tracks, and optional quality renditions.
- Per-student playback positions are private and written only through an enrolment-checking database function.
- YouTube and Vimeo retain their existing embedded players; direct MP4/WebM and HLS use the advanced player.

## Accessibility and resilience
Native buttons/selects, labelled ranges, visible focus, keyboard shortcuts outside editable fields, reduced-motion-friendly transitions, signed URL expiry handling, HLS cleanup, and explicit loading/error/empty states. No autoplay with sound and no progress writes for anonymous users.
