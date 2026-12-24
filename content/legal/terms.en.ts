import type { LegalText } from "./types";
import { GRADESCOPE_ENABLED } from "@/shared/gradescope-switch";

const text: LegalText = {
  intro: "These are the rules for using Cheesefork++, and what you can and can't expect from it.",
  short: [
    { icon: "landmark", text: "Cheesefork++ is an independent student project, not a Technion service." },
    { icon: "calendar", text: "Deadlines here can be wrong or late. The course site always decides." },
    { icon: "user", text: "Connect only your own accounts." },
    { icon: "warning", text: GRADESCOPE_ENABLED ? "Two optional connections carry a risk: Moodle with submissions, and Gradescope." : "One optional connection carries a risk: Moodle with submissions." },
    { icon: "bot", text: "You may connect AI to your own data. Course rules on AI still apply." },
  ],
  sections: [
    {
      id: "agreement",
      icon: "handshake",
      title: "Agreeing to these terms",
      blocks: [
        { p: "By opening an account or using Cheesefork++, you agree to these terms. If you don't agree, please don't use it. The [privacy policy](/privacy) explains what we do with your data." },
        { p: "Cheesefork++ is free and meant for students aged 16 and over. If you're under 18, use it only with the agreement of a parent or guardian." },
        { p: "It is run by:" },
        { contact: true },
      ],
    },
    {
      id: "independent",
      icon: "landmark",
      title: "Not a Technion service",
      blocks: [
        { p: "Cheesefork++ isn't connected to the Technion, and the Technion doesn't run, check or approve it. The same goes for Moodle, WeBWorK, Gradescope, Google and Anthropic. Their names appear only to say what can be connected, and belong to their owners." },
        { p: "These terms don't replace the Technion's regulations. If the two conflict, follow the Technion's." },
      ],
    },
    {
      id: "account",
      icon: "key",
      title: "Your account and passwords",
      blocks: [
        {
          ul: [
            "Give a real email address, and keep your sign-in details to yourself.",
            "**Never give us your Technion password,** and don't type it anywhere on Cheesefork++. We'll never ask for it. You sign in to Technion sites only on the Technion's own pages.",
            "Your private calendar links and access keys work like passwords. Don't share them.",
            "If you think someone got into your account, disconnect your services and [tell us](#contact).",
          ],
        },
      ],
    },
    {
      id: "connections",
      icon: "link",
      title: "Connecting other services",
      blocks: [
        { p: "You choose what to connect. When you connect a service, you ask us to use it there for you, as described here, and confirm that the account is yours." },
        {
          ul: [
            "Connect only your own accounts and links, never someone else's.",
            "Each service has its own rules, and they keep applying to you. If a service or the Technion doesn't allow a connection, don't use it.",
            "We only read, with one exception: homework you submit to Moodle yourself, by choosing files and pressing “Yes, submit”. We never submit or change anything on our own.",
            "A service may change, block or end a connection at any time. We may also turn one off, for example if its owner asks.",
            "You can disconnect at any time in Settings → Plugins.",
          ],
        },
      ],
    },
    {
      id: "moodle",
      icon: "warning",
      title: "Moodle with submissions: please read",
      blocks: [
        { note: "**This connection is optional, and the Technion hasn't approved it.** If you're not sure, choose “calendar only”: it uses the private calendar link that Moodle itself offers.", tone: "warn" },
        {
          ul: [
            "To know what you submitted, we use a Moodle access key, of the kind the Moodle phone app uses.",
            "The key acts as you. We use it to read your courses, assignments, course files and submissions, and to submit homework when you ask for it.",
            "**Submitting is your responsibility.** Check in Moodle that the right files arrived and in time. Our site can fail or be slow, so don't leave it to the last minute. If something doesn't work here, submit in Moodle itself.",
            "Submitting again replaces the files you submitted before, as it does in Moodle.",
            "Technion rules require permission to use its computer systems. We can't promise that the Technion sees this use as allowed.",
            "Moodle doesn't let students cancel the key. Disconnecting deletes our copy, and the key itself ends when Moodle ends it.",
          ],
        },
      ],
    },
    ...(GRADESCOPE_ENABLED
      ? [
          {
            id: "gradescope",
            icon: "warning",
            title: "Gradescope: please read",
            blocks: [
              { note: "**Gradescope's terms don't allow tools like this one to read its pages.** Connecting it is optional and your decision, and Gradescope could limit or close your access because of it.", tone: "warn" },
              {
                ul: [
                  "The Chrome extension reads your own Gradescope pages, in your browser, when you open or refresh Cheesefork++.",
                  "It reads slowly, one page at a time, and at most 12 courses.",
                  "If losing access to Gradescope would hurt your studies, don't connect it. You can add those deadlines by hand.",
                  "Gradescope's rules are in its [terms](https://www.gradescope.com/tos).",
                ],
              },
            ],
          },
        ] satisfies LegalText["sections"]
      : []),
    {
      id: "ai",
      icon: "bot",
      title: "Using AI with Cheesefork++",
      blocks: [
        { p: "You're welcome to use AI tools with your own data, within these limits." },
        { p: "**Allowed**" },
        {
          ul: [
            "Connecting Claude through Settings → Plugins",
            "Asking AI about your own week, deadlines and notes",
            "Letting AI add and edit your tasks and planned work",
            "Copying or downloading your own data to an AI tool you choose",
          ],
        },
        { p: "**Not allowed**" },
        {
          ul: [
            "Giving an AI tool your password, cookies or access keys",
            "Using AI to reach or collect other people's data",
            "Getting around limits, or copying the course database",
            "Breaking the course's or the Technion's rules on AI",
          ],
        },
        {
          ul: [
            "Once data reaches an AI company, that company's terms and privacy policy apply. The Technion may recommend or require particular AI tools, so check its current guidelines.",
            "AI makes mistakes. Check what it says and what it changed before you rely on it.",
            "Text written by course staff belongs to them. Give it to an AI tool only if the course allows it.",
          ],
        },
      ],
    },
    {
      id: "integrity",
      icon: "graduation",
      title: "Academic integrity",
      blocks: [{ p: "Cheesefork++ is for planning, not for solving. Don't use it to share solutions, to submit work that isn't yours or to break the rules of a course. More on the [academic integrity](/integrity) page." }],
    },
    {
      id: "accuracy",
      icon: "calendar",
      title: "Deadlines can be wrong",
      blocks: [
        { note: "**The course site and the Technion's systems always decide.** Check every important deadline and exam there.", tone: "warn" },
        { p: "Information is copied from other services. It can be late, missing or wrong, for example when a link stops working or a lecturer changes a date. An assignment marked “Submitted” here isn't proof that it was submitted. Submitting on time stays your responsibility." },
      ],
    },
    {
      id: "use",
      icon: "ban",
      title: "What isn't allowed",
      blocks: [
        {
          ul: [
            "Trying to reach another person's account or data.",
            "Getting around security or usage limits, or overloading the site or the services connected to it.",
            "Collecting data in bulk, or details of staff or students.",
            "Using Cheesefork++ for anything illegal, or pretending to be someone else.",
            "Selling access to the service, or using it to advertise.",
          ],
        },
        { p: "Checking the security of your own copy of the code is welcome. Don't test the live site in a way that could harm it or reach other people's data." },
      ],
    },
    {
      id: "content",
      icon: "file",
      title: "Your content and others' content",
      blocks: [
        {
          ul: [
            "Your notes, tasks and plans are yours. You allow us only to store, process and show them so the service works for you.",
            "Comments you write on feature requests are shown to everyone signed in, with your display name. You can delete them, and we may remove comments that hurt people or break these terms.",
            "Assignment text belongs to the people who wrote it. You see it only if it reached you through your own connection, for your personal study. Don't publish or pass it on without permission.",
            "Don't save material here that you're not allowed to keep.",
          ],
        },
        { p: "If you think something here violates your rights, [write to us](#contact). We'll check it and remove what needs removing." },
      ],
    },
    {
      id: "open-source",
      icon: "code",
      title: "Open source",
      blocks: [
        { p: "The code is [public on GitHub](https://github.com/Gilad-Weinberger/cheesefork_plus_plus) under the MIT licence. You can read it, run your own copy and suggest changes with a pull request. A change enters this site only after we approve it." },
        { p: "The licence covers the code. It doesn't cover the Cheesefork++ name, this site, its data or course material. Anyone who runs their own copy is responsible for it." },
        { p: "Cheesefork++ uses the open course data of [CheeseFork](https://cheesefork.cf), with thanks, and uses its name with permission. The two are separate projects, and CheeseFork isn't responsible for this site." },
      ],
    },
    {
      id: "availability",
      icon: "refresh",
      title: "The service can change",
      blocks: [{ p: "Students run Cheesefork++ in their free time. It can be down, change, or lose features, and it may close one day. If we plan to close it, we'll try to announce it at least 30 days ahead so you can download your data." }],
    },
    {
      id: "ending",
      icon: "trash",
      title: "Closing an account",
      blocks: [
        { p: "You can delete your account at any time in Settings → Privacy. It takes effect right away and can't be undone." },
        { p: "We may limit or close an account that breaks these terms, harms others or puts the service at risk. When possible we'll say why, let you respond first, and let you take your data. In an urgent case, such as a security problem, we may act first and explain afterwards." },
      ],
    },
    {
      id: "liability",
      icon: "shield",
      title: "Responsibility",
      blocks: [
        { p: "Cheesefork++ is free and offered as it is. We work to keep it correct and available, but can't promise that it always will be." },
        { p: "As far as the law allows, we aren't responsible for damage caused by relying on information here without checking the official source, by faults in services we don't control, or by a connection you chose after the warnings above." },
        { p: "Nothing here limits responsibility that the law doesn't allow us to limit, such as for damage caused on purpose or for bodily harm, or takes away rights the law gives you." },
      ],
    },
    {
      id: "law",
      icon: "scale",
      title: "Law",
      blocks: [{ p: "Israeli law applies to these terms. Any dispute goes to the court that has authority under the law. We'd be glad if you [wrote to us](#contact) first, so we can try to solve it. If a court finds one part invalid, the rest stays in force." }],
    },
    {
      id: "changes",
      icon: "pencil",
      title: "Changes to these terms",
      blocks: [
        { p: "We'll post every change here and update the date at the top. We'll announce an important change on the site at least 14 days before it starts, unless the law or a security problem requires it sooner. A change applies only from that day on. If you don't agree, you can stop using the site and delete your account." },
        { p: "The Hebrew version is the binding one if the two differ." },
      ],
    },
    {
      id: "contact",
      icon: "mail",
      title: "Contact",
      blocks: [{ p: "For questions, reports or a request to remove content. Also write to us if something on the site isn't accessible to you, and we'll try to fix it." }, { contact: true }],
    },
  ],
};
export default text;
