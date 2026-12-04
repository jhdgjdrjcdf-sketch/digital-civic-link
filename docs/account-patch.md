# Patch for existing account page

File: `src/routes/account.tsx`

1. Add this import with the other component imports:

```tsx
import { AvatarProfileCard } from "@/components/avatar/AvatarProfileCard";
```

2. In `AccountPage`, inside the `<div className="space-y-6">`, place this component immediately after the account information `<section className="card-soft space-y-2 p-4">` and before the certificates section:

```tsx
<AvatarProfileCard />
```

Do not replace the rest of `account.tsx`.
