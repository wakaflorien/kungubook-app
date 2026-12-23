import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { PROVIDERS } from '../../../features/accounts/meta';
import { clearCapture, useCapture } from '../../../features/capture/useCapture';
import { parseMessage } from '../../../lib/parsers';
import { Button, FlowScreen, Input, Text } from '../../../ui';

/** "an MTN MoMo message", "a Bank of Kigali message". */
const article = (name: string) => (/^(MTN|[AEIOU])/.test(name) ? 'an' : 'a');

/** Screen 14 · Paste a message: read on this phone, then checked on screen 15. */
export default function PasteMessage() {
  const router = useRouter();
  const [text, setText] = useState('');
  const [error, setError] = useState<string>();
  const parsed = parseMessage(text);

  // The text is only needed while this flow is open.
  useEffect(() => clearCapture, []);

  const provider = parsed && parsed.provider !== 'other' ? PROVIDERS[parsed.provider].name : null;
  const help = !parsed
    ? undefined
    : provider
      ? `Looks like ${article(provider)} ${provider} message`
      : "We don't know this message format, so check every detail on the next screen.";

  const read = () => {
    if (!parsed) {
      setError(
        text.trim()
          ? "We couldn't find an amount. Paste the whole message, or add the transaction yourself."
          : 'Paste a message first.',
      );
      return;
    }
    useCapture.setState({ read: { text, parsed }, draft: null });
    router.push('/transactions/new?capture=1');
  };

  return (
    <FlowScreen title="Paste a message" footer={<Button block label="Read message" onPress={read} />}>
      <Text variant="sub" color="ink2">
        Copy a transaction SMS from Messages and paste it here. KunguBook reads the amount, the other person, the date
        and the reference. The message stays on this phone.
      </Text>
      <Input
        label="Message"
        placeholder="Paste the SMS here"
        value={text}
        onChangeText={(v) => {
          setText(v);
          setError(undefined);
        }}
        error={error}
        help={help}
        multiline
        minHeight={132}
        maxHeight={220}
        maxLength={2000}
        autoFocus
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
      />
    </FlowScreen>
  );
}
