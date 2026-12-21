# Security policy

This is sample code. It is not deployed anywhere by its author and carries no support commitment, but security reports are welcome and taken seriously.

## Reporting a vulnerability

Please **do not open a public issue** for a vulnerability. Use GitHub's private vulnerability reporting on this repository (Security tab, "Report a vulnerability").

Include:

- what the issue is and where (file and function);
- a synthetic input that reproduces it;
- what you expected the guard to do.

**Never include real incident data, photos of real sites or people, personal information, tenant ids or credentials.**

## What counts

The most useful reports are guards that can be bypassed:

- emergency language that `detectEmergency` misses in a way a real worker might write it;
- a way to get a photo, a reporter's identity, a phone number or an email onto a Teams card, into the digest or into a Safety Assistant answer;
- a recipient outside the allow-list that `checkRecipients` accepts;
- model output that gets past validation and changes the workflow branch, removes a permit or isolation requirement, or states an area is safe;
- a way to merge two reports without a person.

## Scope

The guard library, scenario runner, demo and agent definitions in this repo. Microsoft products are out of scope here; report those through the Microsoft Security Response Center.

See [docs/security.md](docs/security.md) for the threat model.
