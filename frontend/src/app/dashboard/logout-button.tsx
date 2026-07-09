"use client";

import { Button } from "@/components/ui/button";
import { logout } from "./actions";

export function LogoutButton() {
  return (
    <form action={logout}>
      <Button variant="outline" size="sm" type="submit">
        Log out
      </Button>
    </form>
  );
}
