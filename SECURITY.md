# Security

Ghost Draft runs inside your signed-in Onshape tab, so it is held to a few hard limits:

- It never calls the Onshape API or Onshape's internal web endpoints, and never makes network requests.
- It never reads cookies, local storage, credentials or API keys.
- It only reads the page and dispatches the same clicks and keystrokes a person would.

If you find code in this repo that breaks one of those limits, or a way the script could be made to act on
documents or tabs the user did not choose, please report it privately through GitHub's
"Report a vulnerability" button on the Security tab instead of opening a public issue.
