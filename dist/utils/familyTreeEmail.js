// Keep private family data out of email subjects and bodies, including legacy templates.
export const FAMILY_TREE_EMAIL_CONTENT = {
    FAMILY_TREE_INVITATION_RECEIVED: [
        "Family tree invitation",
        "You have a pending family tree invitation. Sign in or register with your invited contact and verify your account to review pending invitations. If you were not expecting this, ignore this email.",
    ],
    FAMILY_TREE_INVITATION_ACCEPTED: [
        "Family tree invitation accepted",
        "An invitation to your family tree has been accepted.",
    ],
    FAMILY_TREE_INVITATION_REJECTED: [
        "Family tree invitation declined",
        "An invitation to your family tree has been declined.",
    ],
    FAMILY_TREE_INVITATION_ACCESS_GRANTED: [
        "Family tree access granted",
        "Your invitation has been accepted and shared family tree access is available.",
    ],
    FAMILY_TREE_JOIN_REQUEST_RECEIVED: [
        "Family tree join request",
        "A new request to join your family tree is awaiting your review.",
    ],
    FAMILY_TREE_JOIN_REQUEST_SUBMITTED: [
        "Family tree join request submitted",
        "Your request to join a family tree has been submitted and is awaiting approval.",
    ],
    FAMILY_TREE_JOIN_REQUEST_APPROVED: [
        "Family tree join request approved",
        "Your join request has been approved and shared family tree access is available.",
    ],
    FAMILY_TREE_JOIN_REQUEST_REJECTED: [
        "Family tree join request declined",
        "Your request to join a family tree has been declined.",
    ],
    FAMILY_TREE_MEMBER_ADDED: ["Family tree updated", "A member was added to your family tree."],
    FAMILY_TREE_MEMBER_UPDATED: [
        "Family tree updated",
        "A member's details were updated in your family tree.",
    ],
    FAMILY_TREE_MEMBER_DELETED: [
        "Family member removed",
        "A member was removed from your family tree.",
    ],
    FAMILY_TREE_MEMBER_RESTORED: [
        "Family member restored",
        "A member was restored to your family tree.",
    ],
};
export function familyTreeEmailContent(code) {
    if (!Object.hasOwn(FAMILY_TREE_EMAIL_CONTENT, code))
        return null;
    const [title, body] = FAMILY_TREE_EMAIL_CONTENT[code];
    return { title, paragraphs: [body, "Open GarunX to review details securely in your account."] };
}
export const ACCESS_EVENTS = {
    "FAMILY_TREE.INVITATION_CREATED": [
        "INVITATION",
        "PENDING",
        [["FAMILY_TREE_INVITATION_RECEIVED", "invitee"]],
    ],
    "FAMILY_TREE.INVITATION_ACCEPTED": [
        "INVITATION",
        "APPROVED",
        [
            ["FAMILY_TREE_INVITATION_ACCEPTED", "owner"],
            ["FAMILY_TREE_INVITATION_ACCESS_GRANTED", "requester"],
        ],
    ],
    "FAMILY_TREE.INVITATION_REJECTED": [
        "INVITATION",
        "REJECTED",
        [["FAMILY_TREE_INVITATION_REJECTED", "owner"]],
    ],
    "FAMILY_TREE.JOIN_REQUESTED": [
        "JOIN_REQUEST",
        "PENDING",
        [
            ["FAMILY_TREE_JOIN_REQUEST_RECEIVED", "owner"],
            ["FAMILY_TREE_JOIN_REQUEST_SUBMITTED", "requester"],
        ],
    ],
    "FAMILY_TREE.JOIN_APPROVED": [
        "JOIN_REQUEST",
        "APPROVED",
        [["FAMILY_TREE_JOIN_REQUEST_APPROVED", "requester"]],
    ],
    "FAMILY_TREE.JOIN_REJECTED": [
        "JOIN_REQUEST",
        "REJECTED",
        [["FAMILY_TREE_JOIN_REQUEST_REJECTED", "requester"]],
    ],
};
export function accessEventPolicy(eventType) {
    return Object.hasOwn(ACCESS_EVENTS, eventType)
        ? ACCESS_EVENTS[eventType]
        : null;
}
export function accessCodePolicy(code) {
    for (const [type, status, recipients] of Object.values(ACCESS_EVENTS)) {
        for (const [candidate, target] of recipients)
            if (candidate === code)
                return { type, status, target };
    }
    return null;
}
//# sourceMappingURL=familyTreeEmail.js.map