# Architecture rules

- Store payment-only product names in `private_settings` and read them server-side for every new charge; keep storefront names, prices and analytics independent of gateway labels.
- Protect gateway-name administration inside each server function before loading the privileged client; the admin page itself is not an authorization boundary.
- Legacy card payments forward the SDK's opaque payinCard unchanged, never retry card POSTs, and persist orders before returning the complete pending-3DS response; this avoids invalid authentication and duplicate charges.
- Legacy webhook notifications only supply a validated ID; confirm status with the authenticated provider API before reporting a paid sale, because notifications have no signature.
- Gate all Meta browser initialization and server events on the private activation setting; never initialize an unconditional head pixel or fallback, so the admin switch stops both tracking channels without deleting credentials.
- UTMify delivery uses the stored order ID and creation time for pending/paid updates and bounded transient retries; never return credential fragments or provider response bodies, because retries must not duplicate revenue or leak secrets.
- Use the shared public Pix discount setting in checkout display and charge creation, never card availability or admin access, so displayed and charged totals stay identical.