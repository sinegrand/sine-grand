// For the checks on a Mac: a program that goes on while we wait, and a look into the page of the plug-in's window. Used by au.mm and vst3.mm
#pragma once
#import <Cocoa/Cocoa.h>
#import <WebKit/WebKit.h>

#include <functional>
#include <string>

static void beginProgram() { [NSApplication sharedApplication]; [NSApp setActivationPolicy:NSApplicationActivationPolicyAccessory]; [NSApp finishLaunching]; }
static void wait(double s, const std::function<void()>& sound) {      // the window needs the main thread; the sound goes on meanwhile
  NSDate* end = [NSDate dateWithTimeIntervalSinceNow:s];
  while (end.timeIntervalSinceNow > 0) @autoreleasepool { sound(); [NSRunLoop.mainRunLoop runUntilDate:[NSDate dateWithTimeIntervalSinceNow:.01]]; while (NSEvent* e = [NSApp nextEventMatchingMask:NSEventMaskAny untilDate:nil inMode:NSDefaultRunLoopMode dequeue:YES]) [NSApp sendEvent:e]; }
}
static NSWindow* frameFor(double w, double h) { NSWindow* f = [[NSWindow alloc] initWithContentRect:NSMakeRect(40, 40, w, h) styleMask:NSWindowStyleMaskTitled backing:NSBackingStoreBuffered defer:NO]; f.releasedWhenClosed = NO; [f orderFrontRegardless]; return f; }
static WKWebView* pageIn(NSView* v) { if ([v isKindOfClass:WKWebView.class]) return (WKWebView*) v; for (NSView* s in v.subviews) if (WKWebView* w = pageIn(s)) return w; return nil; }
static std::string ask(WKWebView* w, NSString* what, const std::function<void()>& sound) {
  __block bool done = false; __block NSString* got = nil; [w evaluateJavaScript:[NSString stringWithFormat:@"String(%@)", what] completionHandler:^(id r, NSError* e) { got = e ? [@"error: " stringByAppendingString:e.userInfo[@"WKJavaScriptExceptionMessage"] ?: e.localizedDescription] : [r description]; done = true; }];
  for (int i = 0; i < 500 && !done; i++) wait(.01, sound); return done ? std::string((got ?: @"").UTF8String) : "no answer";
}
static bool ready(WKWebView* w, const std::function<void()>& sound) {
  std::string r; for (int i = 0; i < 80 && r != "true"; i++) { wait(.25, sound); r = ask(w, @"document.readyState==='complete' && typeof piano==='object' && !!document.querySelector('#dials .dial')", sound); }
  printf("      %s\n      WebGL2: %s, screen enlarged %s times\n", ask(w, @"navigator.userAgent", sound).c_str(), ask(w, @"(c=>c?c.isContextLost()?'lost':c.getParameter((c.getExtension('WEBGL_debug_renderer_info')||{UNMASKED_RENDERER_WEBGL:c.RENDERER}).UNMASKED_RENDERER_WEBGL):'none')(document.createElement('canvas').getContext('webgl2'))", sound).c_str(), ask(w, @"devicePixelRatio", sound).c_str());
  if (r != "true") printf("      the page stopped: %s\n", ask(w, @"(()=>{const s=[...document.scripts];for(let i=s.length-2;i<s.length;i++)try{new Function(s[i].text)()}catch(e){return i+': '+e.message+', line '+e.line+' '+e.stack}return 'not a second time'})()", sound).c_str());      // run the last scripts again, to hear why
  return r == "true";
}
static void picture(WKWebView* w, const char* file, const std::function<void()>& sound) {
  __block bool done = false; [w takeSnapshotWithConfiguration:nil completionHandler:^(NSImage* image, NSError* e) { if (image) { NSBitmapImageRep* bits = [[NSBitmapImageRep alloc] initWithData:image.TIFFRepresentation]; [[bits representationUsingType:NSBitmapImageFileTypePNG properties:@{}] writeToFile:@(file) atomically:YES]; } else printf("      no picture: %s\n", e.localizedDescription.UTF8String); done = true; }]; for (int i = 0; i < 500 && !done; i++) wait(.01, sound);
}
static NSEvent* command(NSString* key, NSWindow* w) { return [NSEvent keyEventWithType:NSEventTypeKeyDown location:NSZeroPoint modifierFlags:NSEventModifierFlagCommand timestamp:0 windowNumber:w.windowNumber context:nil characters:key charactersIgnoringModifiers:key isARepeat:NO keyCode:40]; }
