import React, { useEffect, useState } from 'react';
import { BackHandler, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Library } from './src/screens/Library';
import { Editor } from './src/screens/Editor';
import { C } from './src/ui/theme';

export default function App() {
  const [openId, setOpenId] = useState<string | null>(null);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (openId) { setOpenId(null); return true; }
      return false;
    });
    return () => sub.remove();
  }, [openId]);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <StatusBar style="light" />
      {openId ? <Editor key={openId} id={openId} onClose={() => setOpenId(null)} /> : <Library onOpen={setOpenId} />}
    </View>
  );
}
