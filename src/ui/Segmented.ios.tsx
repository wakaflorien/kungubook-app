import { Picker, Text } from '@expo/ui/swift-ui';
import { pickerStyle, tag } from '@expo/ui/swift-ui/modifiers';
import type { SegmentedProps } from './Segmented';
import { SwiftHost } from './SwiftHost';

/** iOS: a native segmented control (SwiftUI Picker, segmented style). */
export function Segmented<T extends string>({ options, value, onChange }: SegmentedProps<T>) {
  return (
    <SwiftHost matchContents={{ vertical: true }} style={{ alignSelf: 'stretch' }}>
      <Picker modifiers={[pickerStyle('segmented')]} selection={value} onSelectionChange={(v) => onChange(v as T)}>
        {options.map((o) => (
          <Text key={o.value} modifiers={[tag(o.value)]}>
            {o.label}
          </Text>
        ))}
      </Picker>
    </SwiftHost>
  );
}
