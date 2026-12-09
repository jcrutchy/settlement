// A neighbour that attacks as soon as it can field 20 force and touches you, never makes peace, and keeps a fifth of its people under arms.
Settlement.policy = { war: {
    declare: o => !!o.contact && !o.atWar && o.truce <= 0 && o.age > 3600 && o.myForce >= 20,
    acceptPeace: o => false, suePeace: o => false,
    armyShare: o => o.contact ? 0.2 : 0.05
} };
