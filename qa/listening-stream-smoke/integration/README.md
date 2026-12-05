# Listening Practice UI · isolated QA only
Published Main checked: 08854f5d6b5d65d0caead03ec6a142d894e8186e, Netlify deploy 6b1245bd19804a7ee59674f9 (locked).
Separate route: /study/listening-center.html, following the JLPT /study/jlpt-center pattern.
The real Video tab stays at /video-class.html; no new bottom tab. Study active on Listening.
The sixth Hamburger shortcut replaces only the Portal tile. The original Portal section at /#portal is untouched.
Standalone QA preview uses the exact Main unified header and floating dock styles with the actual logo. Existing non-Listening links open the unchanged Main site. The QA integration overlay uses same-origin links instead.
All 35 verified titles and dashboard second-floor durations, 70 questions, and user-measured total 42:23. Free TRUCK 1/2, simulated roles, and completion are demo only.
No video src, download URL, Cloudflare ID, secret, API request, DB, Identity, or Payment change in the preview.
A future isolated full-app QA build can run the explicit --qa-only overlay after the existing Main build. It is intentionally not registered in the Main build, and this overlay is not a verified full-app release.
