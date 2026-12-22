import type { PropsWithChildren } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View, type TextInputProps, type TextProps, type ViewStyle, type StyleProp } from 'react-native';
import { useTheme } from '../theme';

export function Body({ style, ...props }: TextProps) {
  const { styles } = useTheme();
  return <Text {...props} style={[styles.text, style]} />;
}

type ButtonProps = PropsWithChildren<{
  onPress(): void;
  disabled?: boolean;
  accent?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}>;
export function Button({ children, onPress, disabled, accent, accessibilityLabel, style }: ButtonProps) {
  const { styles } = useTheme();
  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel}
    accessibilityState={{ disabled: Boolean(disabled) }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.button, accent && styles.accentButton, disabled && styles.disabled, pressed && styles.pressed, style]}>
    <Text style={[styles.buttonText, accent && styles.accentButtonText]}>{children}</Text>
  </Pressable>;
}

export function Field({ label, error, hint, ...props }: TextInputProps & { label: string; error?: string; hint?: string }) {
  const { styles, colors } = useTheme();
  return <View style={styles.field}>
    <Body style={styles.label}>{label}</Body>
    <TextInput accessibilityLabel={label} accessibilityHint={error || hint} placeholderTextColor={colors.muted}
      autoCapitalize="none" autoCorrect={false} {...props} style={[styles.input, error && styles.inputError, props.style]} />
    {hint && <Body style={styles.hint}>{hint}</Body>}
    {error && <Body style={styles.error} accessibilityRole="alert">{error}</Body>}
  </View>;
}

export function FormError({ message }: { message: string }) {
  const { styles } = useTheme();
  return message ? <View style={styles.errorBox}><Body style={styles.error} accessibilityRole="alert">{message}</Body></View> : null;
}

export function AuthLayout({ title, subtitle, children, footer }: PropsWithChildren<{ title: string; subtitle: string; footer: React.ReactNode }>) {
  const { styles } = useTheme();
  return <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <ScrollView contentContainerStyle={styles.authPage} keyboardShouldPersistTaps="handled">
      <View style={styles.authCard}>
        <Body style={[styles.brand, styles.authBrand]}>RadioJuke</Body>
        <Body style={styles.title} accessibilityRole="header">{title}</Body>
        <Body style={styles.muted}>{subtitle}</Body>
        {children}
        <Body style={styles.authFooter}>{footer}</Body>
      </View>
    </ScrollView>
  </KeyboardAvoidingView>;
}
