# SCRAZ Platform

The SCRAZ public website and Forms-first community reporting pilot. Businesses and community members submit information through Google Forms; authorized SCRAZ staff review responses in private Google Sheets. The website itself does not provide user accounts, login portals, or a database.

## Configure Google Forms

Create two separate Google Forms:

1. **Business impact report** — collect organization name, contact email, impact area, report title/description, contribution value if appropriate, and an evidence URL.
2. **Community need** — collect the need, location, category, description, and optional follow-up contact details.

Use the responder links (not the form editor links) from Google Forms. The current forms are embedded on the Business Submissions and Contact pages. Configure the forms to accept responses without requiring a Google sign-in if that fits SCRAZ's privacy and spam needs. Avoid file-upload questions because Google Forms requires respondents to sign in for uploads; collect an evidence URL instead.

For each form, choose a response destination in Google Sheets. Keep the response spreadsheet restricted to authorized SCRAZ staff and do not enable public or “anyone with the link” access. Google Forms submissions are not automatically shown on this site.

The configured forms are:

- Business impact report: `https://docs.google.com/forms/d/e/1FAIpQLSfhZ8ydGJzPNkipltKlf2fb3t0y3B5gSB7F1eiYPGbmeWlABQ/viewform`
- Community need and support: `https://docs.google.com/forms/d/e/1FAIpQLSexJY5ttKkZUFJ2AMcKIzsGr19OjaF3qtAI33qpWgMU3oaaNQ/viewform`

The public contact email is `scraz.org@gmail.com`.

**Important: respondent access needs owner-side configuration.** A browser preview of both supplied forms currently displays “To fill out this form, you must be signed in.” If the forms are meant for the public, open each form's responder-access settings and allow anyone with the link to respond. Turn off organization-only restrictions and “Limit to 1 response” if those settings require Google sign-in. If collecting email without sign-in, ask respondents to enter their email rather than requiring verified Google-account email. Test both forms in a signed-out/private browser before announcing them.

### Staff review workflow

- Give response-sheet access only to named staff Google accounts.
- Review business reports and community needs in the response sheet; follow up directly by email or phone.
- Add approved, non-sensitive public summaries to the Community Dashboard manually after review.
- Do not publish the raw response spreadsheet or include private contact details in public updates.

## Run locally

Requirements: Node.js 22 or newer and npm.

```sh
npm ci
npm test
npm start
```

Open `http://localhost:3000`. To use another port, set `PORT` in the environment. The local Express server serves static files from `public/`; there are no database migrations or application login secrets.

## Deploy to Render

The included [render.yaml](./render.yaml) deploys a static site from `public/` and runs the integration tests during the build.

1. Push this repository to GitHub.
2. In Render, create a new Blueprint from the repository and review the static-site settings.
3. Deploy the site and test both embedded Google Forms using the public site URL. Use the direct-form links below each embed as a fallback.
4. Open the hosted business and community submission links and verify the responses arrive in the restricted Google Sheets destinations.
5. Confirm the public dashboard contains only information SCRAZ has reviewed and chosen to publish.

The website can be hosted as a static site; no PostgreSQL database or persistent application server is required. Google Forms and Sheets are separate Google services and must be configured and permissioned by SCRAZ.

## Scope and next phase

- The business and community Forms links are public submission entry points, not authenticated portals.
- Submission status, review notes, and private response data are managed by staff in Google Sheets; submitters do not receive a self-service status dashboard.
- The public dashboard is editorial/manual during this pilot and does not display live counts or a live compliance score.
- Later, a standalone admin/business portal can replace Forms and Sheets. Before that migration, define access roles, privacy/retention rules, evidence handling, review states, and a scoring method; import only data SCRAZ is authorized to retain.
