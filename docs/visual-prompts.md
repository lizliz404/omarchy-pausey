# Pausey Visual Generation Prompts

## Product visual direction

Pausey is not a generic cute-pet app. It is a forced-break desktop app where the pet acts as a gentle but non-negotiable gatekeeper.

Core emotional mix:

- warm, cute, slightly mischievous;
- calm enough for wellness;
- firm enough to interrupt work;
- not childish, not corporate, not aggressive.

The visual should communicate:

1. You are in a break now.
2. The break is safe and reversible.
3. The pet is blocking you because you asked it to protect your health.
4. This is desktop-native, not a browser extension.

## App icon prompt

```text
Create a polished macOS/Windows desktop app icon for “Pausey”, a forced-break reminder app with a pet gatekeeper.

Subject: a soft round cat-like guardian sitting in front of a minimal computer screen, gently holding up one paw like “pause”.

Mood: warm, calm, slightly mischievous, protective, non-threatening.

Style: modern 3D clay / soft neumorphic app icon, high quality, simple silhouette, large readable shapes, premium indie desktop app, subtle depth, soft shadows.

Color palette: deep midnight navy background, warm cream pet, soft coral accent, tiny mint-green pause symbol.

Composition: centered, square app icon, clear at 32px and 512px, no text, no watermark, no busy details.

Avoid: scary lock icon, police/security vibe, browser logo, corporate productivity cliché, childish cartoon chaos, excessive fur detail, photorealism.
```

## Overlay hero pet prompt

```text
Create a full-body animated-character reference image for Pausey, a desktop forced-break app.

Character: a round cream-colored cat gatekeeper with tiny ears, soft paws, expressive eyes, and a calm but stubborn expression. It should look cute but impossible to negotiate with.

Pose: standing or sitting in front of the viewer, one paw raised to block the screen, tail curved like a soft barrier.

Mood: “I love you, but no, you are taking the break.” Warm, protective, firm, funny.

Style: clean vector / soft 2.5D illustration suitable for web UI animation; simple shapes that can be recreated in CSS/SVG/Lottie.

Palette: cream, warm coral, midnight blue, muted lavender shadows, mint highlights.

Output: transparent background, centered character, no text, no watermark, no UI frame.

Avoid: anime fanart, photorealistic animal, aggressive monster, meme face, over-detailed fur, copyrighted character resemblance.
```

## Escalation state prompt

```text
Create three character states for a pet gatekeeper in a forced-break desktop app called Pausey.

Same cat character in all three states:

1. Gentle reminder: small, calm, sitting politely with a raised paw.
2. Insistent reminder: larger, leaning forward, paw closer to viewer, mildly unimpressed expression.
3. Full-screen blocker: very large close-up, fills most of the frame, cute but non-negotiable expression, paw covering part of the screen.

Style: consistent clean vector / soft 2.5D, animation-ready, transparent background, simple silhouette, no text.

Emotion: playful escalation, not punishment.

Avoid: fear, anger, violence, shame, guilt, lock/security imagery.
```

## Minimal mode background prompt

```text
Create a calm break-screen background for Pausey, a desktop forced-break app.

Scene: abstract soft gradient with subtle breathing-circle motif, gentle light, minimal shapes, enough empty space for timer and quote text.

Mood: quiet, restorative, not sleepy, not corporate.

Palette: midnight navy, muted lavender, warm cream, subtle coral glow.

Style: premium wellness desktop UI background, soft grain, high resolution 16:9, no text, no watermark.

Avoid: stock yoga imagery, mountains cliché, medical clinic vibe, busy patterns.
```

## Notes for implementation

- Prefer SVG/Lottie-friendly assets over raster-only assets for the pet.
- Keep silhouettes readable at small size.
- App icon should not depend on text because tray/dock/taskbar size is tiny.
- Avoid visual language that implies OS-level security lock. Pausey is a safe visual interruption, not malware cosplay.
