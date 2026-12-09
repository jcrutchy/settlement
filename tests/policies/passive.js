// A neighbour that never declares war and keeps no army: the control for any war policy.
Settlement.policy = { war: { declare: () => false, armyShare: () => 0, suePeace: () => true, acceptPeace: () => true } };
