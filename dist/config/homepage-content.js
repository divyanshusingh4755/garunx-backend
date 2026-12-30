// Initial homepage content extracted from the supplied GarunX Landing Page.fig.
// Verify design-draft figures, location statuses and FAQ answers before public launch.
// Loan-related placeholder testimonial is not carried into production content.
export const defaultHomepage = {
    header: {
        logoUrl: "",
        logoAlt: "Garunx",
        links: [
            {
                label: "Home",
                href: "#home",
            },
            {
                label: "About Garunx",
                href: "#about",
            },
            {
                label: "Our process",
                href: "#how-it-works",
            },
            {
                label: "Family Tree",
                href: "#family-tree",
            },
            {
                label: "Steps",
                href: "#how-it-works",
            },
            {
                label: "Testimonials",
                href: "#testimonials",
            },
            {
                label: "Download",
                href: "#download",
            },
            {
                label: "Faq",
                href: "#faq",
            },
        ],
        action: {
            label: "Download App",
            href: "#download",
        },
    },
    hero: {
        eyebrow: "Sacred Ritual, Made Simple",
        title: "Every Pooja, Every Ritual —",
        accent: "Now at Home,",
        subtitle: "Done it Right Way",
        description: "Pind-Daan, Pooja, and all religious ceremonies — with trusted pandits, in customizable packages.",
        imageUrl: "",
        imageAlt: "Garunx mobile app and ritual booking",
        primaryAction: {
            label: "Explore Packages",
            href: "#featured-packages",
        },
        secondaryAction: {
            label: "Book a Single Service",
            href: "#services",
        },
        benefits: [
            {
                icon: "verified",
                label: "Verified Pandits",
            },
            {
                icon: "pricing",
                label: "Transparent Pricing",
            },
            {
                icon: "customize",
                label: "Customizable Pricing",
            },
        ],
    },
    about: {
        eyebrow: "About Garunx",
        title: "Tradition.",
        accent: "And Convenience.",
        description: "Garunx is a digital platform that offers all Pooja, Pind-Daan, Havan, and religious ceremonies in one place. Our mission is authentic rituals, transparent pricing, and flexibility — so you can choose what you need.",
        imageUrl: "",
        imageAlt: "Pandit performing a traditional ritual",
    },
    steps: {
        eyebrow: "OUR PROCESS",
        title: "Your ritual,",
        accent: "in 6 easy steps.",
        items: [
            {
                title: "Choose a service —",
                description: "Select a single service or full package.",
            },
            {
                title: "Customize it —",
                description: "Select a single service or full package.",
            },
            {
                title: "Request a slot —",
                description: "Choose your preferred date and time.",
            },
            {
                title: "Secure payment —",
                description: "Pay safely through our secure payment gateway.",
            },
            {
                title: "Pandit assigned —",
                description: "Confirmation after a verified pandit is assigned to you or your venue.",
            },
            {
                title: "Complete & review —",
                description: "Share your experience after the ritual is completed.",
            },
        ],
    },
    stats: [
        {
            icon: "temple",
            value: "500+",
            title: "Verified Pandits",
            description: "Experienced & Background-Checked",
        },
        {
            icon: "ritual",
            value: "10K+",
            title: "Rituals Completed",
            description: "Pooja, Pind-Daan & Havans Performed",
        },
        {
            icon: "users",
            value: "25K+",
            title: "Families Served",
            description: "Across India & Abroad",
        },
        {
            icon: "shield",
            value: "98%",
            title: "Satisfaction Rate",
            description: "Positive Reviews & Repeat Bookings",
        },
    ],
    download: {
        eyebrow: "GARUNX ON MOBILE",
        title: "Download",
        accent: "The Garunx App",
        description: "Book a single service or customize a package — all in one app. Choose your ritual, pick a date, and let a verified pandit handle the rest, right from your phone.",
        imageUrl: "",
        imageAlt: "Garunx app preview",
        stores: [
            {
                label: "Google Play",
                caption: "GET IT ON",
                href: "",
            },
            {
                label: "App Store",
                caption: "Download on the",
                href: "",
            },
        ],
    },
    services: {
        eyebrow: "Our Services",
        title: "Everything You Need,",
        accent: "in One Place",
        subheading: "Single Services",
        items: [
            {
                title: "Pandit Ji",
                description: "Verified pandit for any ritual",
                imageUrl: "",
                imageAlt: "Pandit Ji",
                action: {
                    label: "Book Now",
                    href: "#package",
                },
            },
            {
                title: "Pind-Daan Vidhi",
                description: "Proper vidhi for ancestors",
                imageUrl: "",
                imageAlt: "Pind Daan ritual",
                action: {
                    label: "Book Now",
                    href: "#package",
                },
            },
            {
                title: "Havan",
                description: "Traditional Havan for peace",
                imageUrl: "",
                imageAlt: "Havan ceremony",
                action: {
                    label: "Book Now",
                    href: "#package",
                },
            },
        ],
    },
    featured: {
        eyebrow: "Our Packages",
        items: [
            {
                title: "Asthi Visarjan & Pind Daan Seva",
                description: "With Dedicated Coordinator Support & Verified Vedic Pandits",
                highlights: [
                    "Verified Local Pandits",
                    "Boat Arrangements Included",
                    "End-to-End Coordinator Assistance",
                    "Kashi • Prayagraj • Gaya • Haridwar",
                ],
                imageUrl: "",
                imageAlt: "Ghats of Varanasi",
                action: {
                    label: "Book Now",
                    href: "#package",
                },
            },
        ],
    },
    locations: {
        eyebrow: "About Garunx",
        title: "Sacred Rituals Across",
        accent: "India’s Holiest Cities.",
        description: "Verified pandits, local coordination, and authentic vidhi — available at major pilgrimage and ritual hubs.",
        mapImageUrl: "",
        mapImageAlt: "Map of sacred cities",
        items: [
            {
                title: "Haridwar",
                description: "Asthi Visarjan, Ganga Pooja & Havan",
                tags: ["Har Ki Pauri", "Kushavart Ghat"],
                imageUrl: "",
                imageAlt: "Haridwar",
                action: {
                    label: "",
                    href: "",
                },
            },
            {
                title: "Prayagraj",
                description: "Pind-Daan, Kalpvas & Triveni Sangam Rituals",
                tags: ["Triveni Sangam", "Phaphamau Ghat"],
                imageUrl: "",
                imageAlt: "Prayagraj",
                action: {
                    label: "",
                    href: "",
                },
            },
            {
                title: "Haridwar",
                description: "Asthi Visarjan, Ganga Pooja & Havan",
                tags: ["Har Ki Pauri", "Kushavart Ghat"],
                imageUrl: "",
                imageAlt: "Haridwar",
                action: {
                    label: "Coming Soon",
                    href: "",
                },
            },
            {
                title: "Kashi (Varanasi)",
                description: "Pind-Daan, Asthi Visarjan, Ganga Aarti & Brahman Bhoj",
                tags: ["Dashashwamedh Ghat", "Manikarnika Ghat"],
                imageUrl: "",
                imageAlt: "Kashi (Varanasi)",
                action: {
                    label: "Coming Soon",
                    href: "",
                },
            },
        ],
    },
    package: {
        eyebrow: "MAKE IT YOURS",
        title: "Your Package,",
        accent: "Your Way",
        description: "Remove any service you don’t need with a single click. Price updates instantly — you only pay for what you choose.",
        formTitle: "Fill the details below",
        fields: {
            name: "Full name",
            phone: "Phone number",
            email: "Email",
            details: "Message",
            firstName: "First Name",
            lastName: "Last Name",
        },
        submitLabel: "Submit",
        submittingLabel: "Submitting…",
        successMessage: "Thank you! Your request has been received.",
        benefit: "No hidden charges",
        contactEyebrow: "Contact Us",
    },
    familyTree: {
        eyebrow: "Connect with your ancestors.",
        title: "Connect with\nyour,",
        accent: "ancestors.",
        description: "Save your family details — name, relation, gotra — in a private Family Tree so Pind-Daan and Shraddh rituals happen correctly.",
        imageUrl: "",
        imageAlt: "Family tree feature in the Garunx app",
        action: {
            label: "Connect",
            href: "#download",
        },
    },
    testimonials: {
        eyebrow: "TESTIMONIALS",
        title: "What",
        accent: "families say.",
        description: "Real feedback from families who booked Pooja, Pind-Daan, and other rituals through Garunx.",
        items: [
            {
                quote: "Customer testimonial placeholder — approved review to be added.",
                name: "Customer name",
                detail: "Location",
                imageUrl: "",
                imageAlt: "Customer portrait",
                rating: 0,
            },
        ],
    },
    faq: {
        eyebrow: "FAQ",
        title: "Frequently Asked",
        accent: "Questions",
        description: "Everything you need to know before booking a ritual.",
        imageUrl: "",
        imageAlt: "Garunx FAQ and help screen",
        items: [
            {
                question: "Can I book a single service without buying a full package?",
                answer: "You can explore single services or request a custom package using the enquiry form.",
            },
            {
                question: "How does package customization work?",
                answer: "Share your preferred services and requirements using the package enquiry form.",
            },
            {
                question: "Why is the Family Tree needed for Pind-Daan?",
                answer: "The Family Tree helps organize family details and relationships relevant to ancestral rituals.",
            },
            {
                question: "What if I need to cancel or reschedule my booking?",
                answer: "Please refer to the terms for your booking or contact Garunx support for assistance.",
            },
            {
                question: "Can I choose my preferred date and time for the ritual?",
                answer: "Share your preferred date and time when requesting your ritual. Availability is subject to confirmation.",
            },
        ],
    },
    footer: {
        logoUrl: "",
        logoAlt: "Garunx",
        tagline: "Sacred Ritual, Made Simple",
        links: [
            {
                label: "Home",
                href: "#home",
            },
            {
                label: "About Garunx",
                href: "#about",
            },
            {
                label: "Our process",
                href: "#how-it-works",
            },
            {
                label: "Family Tree",
                href: "#family-tree",
            },
            {
                label: "Steps",
                href: "#how-it-works",
            },
            {
                label: "Testimonials",
                href: "#testimonials",
            },
            {
                label: "Download",
                href: "#download",
            },
            {
                label: "Faq",
                href: "#faq",
            },
        ],
        legalLinks: [
            {
                label: "Privacy Policy",
                href: "",
            },
            {
                label: "Terms & Conditions",
                href: "",
            },
        ],
        copyright: "© 2026 Garunx. All rights reserved.",
    },
};
//# sourceMappingURL=homepage-content.js.map