"use client";

import { useCallback, useState, useSyncExternalStore } from "react";
import * as telegram from "@/telegram";
import { useMe } from "./_client/data";
import { FirstRun } from "./_screens/first-run";
import { HomeScreen } from "./_screens/home";
import { InviteScreen } from "./_screens/invite";

// Telegram тримає start_param увесь сеанс: після вступу запрошення більше не показуємо.
let inviteSeen = false;
const never = () => () => {};

export default function Start() {
  const me = useMe();
  const startToken = useSyncExternalStore(never, () => (inviteSeen ? "" : telegram.startParam()), () => "");
  const [, rerender] = useState(0);
  const leaveInvite = useCallback(() => {
    inviteSeen = true;
    rerender((n) => n + 1);
  }, []);

  if (me.data && startToken) {
    return <InviteScreen token={startToken} hasSpace={me.data.spaces.length > 0} onDone={leaveInvite} />;
  }
  if (me.data && me.data.spaces.length === 0) return <FirstRun />;
  return <HomeScreen spaceId={me.data?.spaces[0]?.id} />;
}
