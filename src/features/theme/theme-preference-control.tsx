"use client";

import { RadioButton, RadioButtonGroup } from "@carbon/react";
import { useTheme, type ThemePreference } from "./theme-provider";

export function ThemePreferenceControl() {
  const { preference, setPreference } = useTheme();
  return <RadioButtonGroup
    name="theme-preference"
    legendText="Color theme"
    valueSelected={preference}
    onChange={(value) => setPreference(value as ThemePreference)}
    orientation="horizontal"
  >
    <RadioButton id="theme-system" labelText="Use system" value="system" />
    <RadioButton id="theme-light" labelText="Gray 10 light" value="g10" />
    <RadioButton id="theme-dark" labelText="Gray 100 dark" value="g100" />
  </RadioButtonGroup>;
}
