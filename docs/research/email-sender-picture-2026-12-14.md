# A picture beside our emails (2026-12-14)

Adam: our mails (password reset, invites) "don't have a profile pic, so it looks bad". How do we get a logo beside them in inboxes?

**The setup on 2026-12-14:** Supabase Auth sends through Resend SMTP as `Waymark <no-reply@waymarrk.com>`. waymarrk.com has no DMARC record, no MX at the root (it can't receive mail) and no BIMI record. Its DNS is at Vercel (`ns1.vercel-dns.com`, `ns2.vercel-dns.com`).

## Options

| Option | Cost | Where it shows | Effort or catch |
|---|---|---|---|
| BIMI with a VMC | about $1,400–1,550 a year (resellers) | Gmail (with a checkmark), Yahoo, Apple Mail | Needs a registered trademark (6–12 months) and DMARC at quarantine or reject. Not realistic for us. |
| BIMI with a CMC | about $800–1,100 a year (DigiCert resellers) | Gmail (logo, no checkmark), Yahoo; Apple unclear | Needs DMARC p=quarantine/reject at pct=100, an SVG Tiny PS logo and about 12 months of the logo in use. Too costly. |
| BIMI with no certificate | $0 | Yahoo only, and only at quarantine or reject | Gmail ignores it. Yahoo also weighs the sender's reputation, and we send very little. |
| A Google account for the sender address, with a photo | $0, plus free forwarding (ImprovMX) to verify it | Gmail only: the mobile app and inside an opened mail (per Resend) | Google emails a code to the address, so we'd need an MX or forwarding first. The only evidence is Resend's doc and a 2015 Postmark post. Fragile. |
| Gravatar | $0 | Thunderbird, Airmail, Postbox; not Gmail | Needs a mailbox to verify the address. Few people would see it. |
| Apple Branded Mail (Business Connect) | free, per Apple | iPhone Mail and iCloud Mail on the web | Apple approves the brand; needs DMARC and DKIM. Whether it needs a trademark wasn't confirmed. Heavy for us. |
| The logo inside the email (the template's header) | $0 | Every client, once the mail is opened | Edit the Supabase Auth email templates; minutes. The inbox list doesn't change. |

## DMARC at p=none, on its own

Worth adding. Google requires DMARC only from senders of more than 5,000 mails a day to Gmail, and accepts p=none. Below that, SPF or DKIM is the minimum, though Google recommends all three. DMARC also comes first for any later BIMI. One free TXT record, `v=DMARC1; p=none;` at `_dmarc.waymarrk.com`. Leave out `rua=` until we can receive mail.

## Recommendation

Don't pay for BIMI. Add the DMARC record, and put the Waymark logo at the top of the Supabase email templates. Revisit a CMC only if the game grows and Adam wants the logo in the inbox list itself.

## Sources

- https://knowledge.workspace.google.com/admin/security/set-up-bimi
- https://support.google.com/a/answer/81126
- https://senders.yahooinc.com/bimi/
- https://support.apple.com/en-my/108340
- https://support.apple.com/guide/apple-business-connect/abcb761b19d2/web
- https://resend.com/docs/knowledge-base/how-do-i-send-with-an-avatar
- https://postmarkapp.com/blog/how-to-easily-add-a-sender-image-to-gmail
- https://support.google.com/accounts/answer/27441
- https://www.thesslstore.com/resources/bimi-certificate-cost-for-cmcs-and-vmcs/
- https://www.ssl2buy.com/wiki/bimi-certificate-cost-cmc-and-vmc-pricing
- https://www.improvmx.com/pricing

## Not verified

Apple's current rules for a CMC and a trademark; whether Gmail still shows a Google account's photo on mail sent through Resend; the CMC prices of SSL.com and Entrust; ImprovMX's paid prices.
