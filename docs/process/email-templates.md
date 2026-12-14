# Our email templates

Supabase sends these through Resend ([RUNNING.md, Email](RUNNING.md#email)). The logo is the site's own `apple-touch-icon.png`, so it shows once a mail is opened; the picture beside the sender in the inbox list would need paid BIMI ([research](../research/email-sender-picture-2026-12-14.md)).

Paste each into **both** projects (`waymark-dev`, `waymark-prod`): **Authentication → Emails → Templates**, pick the template, set the subject, then paste the body into the editor's source view and **Save**. Our Supabase key can't write auth settings (403), so this is done by hand. Links expire after an hour (`mailer_otp_exp` 3600 on both, read back 2026-12-14).

## Reset password

**Subject:** Reset your Waymark password

```html
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4efe6;padding:24px 0;font-family:Georgia,'Times New Roman',serif;">
  <tr><td align="center">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:12px;overflow:hidden;">
      <tr><td align="center" style="background:#2a1a10;padding:20px;">
        <img src="https://waymarrk.com/apple-touch-icon.png" width="64" height="64" alt="" style="display:block;border:0;border-radius:12px;">
        <div style="color:#f2c14e;font-size:20px;margin-top:8px;letter-spacing:1px;">Waymark</div>
      </td></tr>
      <tr><td style="padding:24px 28px;color:#2b2b2b;font-size:16px;line-height:1.5;">
        <h2 style="margin:0 0 12px;font-size:22px;color:#24160e;">Reset your password</h2>
        <p>Someone asked to reset the password for this email on Waymark.</p>
        <p style="margin:24px 0;"><a href="{{ .ConfirmationURL }}" style="background:#e8a33d;color:#24160e;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold;">Choose a new password</a></p>
        <p style="color:#6b6b6b;font-size:13px;word-break:break-all;">Or open this link: <a href="{{ .ConfirmationURL }}" style="color:#6b4a1f;">{{ .ConfirmationURL }}</a></p>
        <p style="color:#6b6b6b;font-size:14px;">If it wasn&rsquo;t you, ignore this email: your password stays as it is.</p>
      </td></tr>
    </table>
  </td></tr>
</table>
```

## Invite user

**Subject:** Your invitation to Waymark

```html
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4efe6;padding:24px 0;font-family:Georgia,'Times New Roman',serif;">
  <tr><td align="center">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:12px;overflow:hidden;">
      <tr><td align="center" style="background:#2a1a10;padding:20px;">
        <img src="https://waymarrk.com/apple-touch-icon.png" width="64" height="64" alt="" style="display:block;border:0;border-radius:12px;">
        <div style="color:#f2c14e;font-size:20px;margin-top:8px;letter-spacing:1px;">Waymark</div>
      </td></tr>
      <tr><td style="padding:24px 28px;color:#2b2b2b;font-size:16px;line-height:1.5;">
        <h2 style="margin:0 0 12px;font-size:22px;color:#24160e;">You&rsquo;re invited to Waymark</h2>
        <p>Your request to join Waymark was accepted. Waymark is a small city where you learn Arabic and Morse code, one step a day.</p><p>Follow the link to choose your password and step in.</p>
        <p style="margin:24px 0;"><a href="{{ .ConfirmationURL }}" style="background:#e8a33d;color:#24160e;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold;">Choose a password</a></p>
        <p style="color:#6b6b6b;font-size:13px;word-break:break-all;">Or open this link: <a href="{{ .ConfirmationURL }}" style="color:#6b4a1f;">{{ .ConfirmationURL }}</a></p>
        <p style="color:#6b6b6b;font-size:14px;">The link works once and expires after an hour. If it has expired, ask for a new one on the landing page.</p>
      </td></tr>
    </table>
  </td></tr>
</table>
```

## Change email address

**Subject:** Confirm your new email for Waymark

```html
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4efe6;padding:24px 0;font-family:Georgia,'Times New Roman',serif;">
  <tr><td align="center">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:12px;overflow:hidden;">
      <tr><td align="center" style="background:#2a1a10;padding:20px;">
        <img src="https://waymarrk.com/apple-touch-icon.png" width="64" height="64" alt="" style="display:block;border:0;border-radius:12px;">
        <div style="color:#f2c14e;font-size:20px;margin-top:8px;letter-spacing:1px;">Waymark</div>
      </td></tr>
      <tr><td style="padding:24px 28px;color:#2b2b2b;font-size:16px;line-height:1.5;">
        <h2 style="margin:0 0 12px;font-size:22px;color:#24160e;">Confirm your new email</h2>
        <p>Follow the link to make {{ .NewEmail }} the email for your Waymark account.</p>
        <p style="margin:24px 0;"><a href="{{ .ConfirmationURL }}" style="background:#e8a33d;color:#24160e;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold;">Confirm new email</a></p>
        <p style="color:#6b6b6b;font-size:13px;word-break:break-all;">Or open this link: <a href="{{ .ConfirmationURL }}" style="color:#6b4a1f;">{{ .ConfirmationURL }}</a></p>
        <p style="color:#6b6b6b;font-size:14px;">If you didn&rsquo;t ask for this, ignore this email: nothing changes.</p>
      </td></tr>
    </table>
  </td></tr>
</table>
```
