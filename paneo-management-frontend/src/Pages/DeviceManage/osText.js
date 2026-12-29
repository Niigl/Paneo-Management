// "Ubuntu 24.04 · apt" aus der { type: "os" }-Meldung des Agents
export const osText = (os) =>
    os && [`${os.name} ${os.version}`.trim(), os.packageManager].filter(Boolean).join(" · ");
