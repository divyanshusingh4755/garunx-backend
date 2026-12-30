export declare const FAMILY_TREE_EMAIL_CONTENT: {
  readonly FAMILY_TREE_INVITATION_RECEIVED: readonly [
    "Family tree invitation",
    "You have a pending family tree invitation. Sign in or register with your invited contact and verify your account to review pending invitations. If you were not expecting this, ignore this email.",
  ];
  readonly FAMILY_TREE_INVITATION_ACCEPTED: readonly [
    "Family tree invitation accepted",
    "An invitation to your family tree has been accepted.",
  ];
  readonly FAMILY_TREE_INVITATION_REJECTED: readonly [
    "Family tree invitation declined",
    "An invitation to your family tree has been declined.",
  ];
  readonly FAMILY_TREE_INVITATION_ACCESS_GRANTED: readonly [
    "Family tree access granted",
    "Your invitation has been accepted and shared family tree access is available.",
  ];
  readonly FAMILY_TREE_JOIN_REQUEST_RECEIVED: readonly [
    "Family tree join request",
    "A new request to join your family tree is awaiting your review.",
  ];
  readonly FAMILY_TREE_JOIN_REQUEST_SUBMITTED: readonly [
    "Family tree join request submitted",
    "Your request to join a family tree has been submitted and is awaiting approval.",
  ];
  readonly FAMILY_TREE_JOIN_REQUEST_APPROVED: readonly [
    "Family tree join request approved",
    "Your join request has been approved and shared family tree access is available.",
  ];
  readonly FAMILY_TREE_JOIN_REQUEST_REJECTED: readonly [
    "Family tree join request declined",
    "Your request to join a family tree has been declined.",
  ];
  readonly FAMILY_TREE_MEMBER_ADDED: readonly [
    "Family tree updated",
    "A member was added to your family tree.",
  ];
  readonly FAMILY_TREE_MEMBER_UPDATED: readonly [
    "Family tree updated",
    "A member's details were updated in your family tree.",
  ];
  readonly FAMILY_TREE_MEMBER_DELETED: readonly [
    "Family member removed",
    "A member was removed from your family tree.",
  ];
  readonly FAMILY_TREE_MEMBER_RESTORED: readonly [
    "Family member restored",
    "A member was restored to your family tree.",
  ];
};
export type FamilyTreeEmailCode = keyof typeof FAMILY_TREE_EMAIL_CONTENT;
export declare function familyTreeEmailContent(code: string): {
  title: string;
  paragraphs: string[];
} | null;
export declare const ACCESS_EVENTS: {
  readonly "FAMILY_TREE.INVITATION_CREATED": readonly [
    "INVITATION",
    "PENDING",
    readonly [readonly ["FAMILY_TREE_INVITATION_RECEIVED", "invitee"]],
  ];
  readonly "FAMILY_TREE.INVITATION_ACCEPTED": readonly [
    "INVITATION",
    "APPROVED",
    readonly [
      readonly ["FAMILY_TREE_INVITATION_ACCEPTED", "owner"],
      readonly ["FAMILY_TREE_INVITATION_ACCESS_GRANTED", "requester"],
    ],
  ];
  readonly "FAMILY_TREE.INVITATION_REJECTED": readonly [
    "INVITATION",
    "REJECTED",
    readonly [readonly ["FAMILY_TREE_INVITATION_REJECTED", "owner"]],
  ];
  readonly "FAMILY_TREE.JOIN_REQUESTED": readonly [
    "JOIN_REQUEST",
    "PENDING",
    readonly [
      readonly ["FAMILY_TREE_JOIN_REQUEST_RECEIVED", "owner"],
      readonly ["FAMILY_TREE_JOIN_REQUEST_SUBMITTED", "requester"],
    ],
  ];
  readonly "FAMILY_TREE.JOIN_APPROVED": readonly [
    "JOIN_REQUEST",
    "APPROVED",
    readonly [readonly ["FAMILY_TREE_JOIN_REQUEST_APPROVED", "requester"]],
  ];
  readonly "FAMILY_TREE.JOIN_REJECTED": readonly [
    "JOIN_REQUEST",
    "REJECTED",
    readonly [readonly ["FAMILY_TREE_JOIN_REQUEST_REJECTED", "requester"]],
  ];
};
export declare function accessEventPolicy(
  eventType: string,
):
  | readonly [
      "INVITATION",
      "PENDING",
      readonly [readonly ["FAMILY_TREE_INVITATION_RECEIVED", "invitee"]],
    ]
  | readonly [
      "INVITATION",
      "APPROVED",
      readonly [
        readonly ["FAMILY_TREE_INVITATION_ACCEPTED", "owner"],
        readonly ["FAMILY_TREE_INVITATION_ACCESS_GRANTED", "requester"],
      ],
    ]
  | readonly [
      "INVITATION",
      "REJECTED",
      readonly [readonly ["FAMILY_TREE_INVITATION_REJECTED", "owner"]],
    ]
  | readonly [
      "JOIN_REQUEST",
      "PENDING",
      readonly [
        readonly ["FAMILY_TREE_JOIN_REQUEST_RECEIVED", "owner"],
        readonly ["FAMILY_TREE_JOIN_REQUEST_SUBMITTED", "requester"],
      ],
    ]
  | readonly [
      "JOIN_REQUEST",
      "APPROVED",
      readonly [readonly ["FAMILY_TREE_JOIN_REQUEST_APPROVED", "requester"]],
    ]
  | readonly [
      "JOIN_REQUEST",
      "REJECTED",
      readonly [readonly ["FAMILY_TREE_JOIN_REQUEST_REJECTED", "requester"]],
    ]
  | null;
export declare function accessCodePolicy(code: string): {
  type: "INVITATION" | "JOIN_REQUEST";
  status: "PENDING" | "REJECTED" | "APPROVED";
  target: "invitee" | "owner" | "requester";
} | null;
//# sourceMappingURL=familyTreeEmail.d.ts.map
