#define PLUG_NAME "Sine Grand"
#define PLUG_MFR "Sine Grand"
#define PLUG_VERSION_HEX 0x00010100
#define PLUG_VERSION_STR "1.1.0"
#define PLUG_UNIQUE_ID 'SnGd'   // hosts find the plug-in in saved projects by these two: never change them
#define PLUG_MFR_ID 'SiGr'
#define PLUG_URL_STR ""
#define PLUG_EMAIL_STR ""
#define PLUG_COPYRIGHT_STR "MIT License"
#define PLUG_CLASS_NAME SineGrand

#define BUNDLE_NAME "SineGrand"
#define BUNDLE_MFR "SineGrand"
#define BUNDLE_DOMAIN "org"

#define PLUG_CHANNEL_IO "0-2"
#define SHARED_RESOURCES_SUBPATH "SineGrand"

#define PLUG_LATENCY 64         // the limiter looks this far ahead (kLatency in engine.h)
#define PLUG_TYPE 1             // an instrument
#define PLUG_DOES_MIDI_IN 1
#define PLUG_DOES_MIDI_OUT 0
#define PLUG_DOES_MPE 0
#define PLUG_DOES_STATE_CHUNKS 0
#define PLUG_HAS_UI 1
#define PLUG_WIDTH 1200
#define PLUG_HEIGHT 680
#define PLUG_MIN_WIDTH 900
#define PLUG_MIN_HEIGHT 480
#define PLUG_MAX_WIDTH 5120
#define PLUG_MAX_HEIGHT 2880
#define PLUG_FPS 60
#define PLUG_SHARED_RESOURCES 0
#define PLUG_HOST_RESIZE 1

#define AUV2_ENTRY SineGrand_Entry
#define AUV2_ENTRY_STR "SineGrand_Entry"
#define AUV2_FACTORY SineGrand_Factory
#define AUV2_VIEW_CLASS SineGrand_View
#define AUV2_VIEW_CLASS_STR "SineGrand_View"

#define AAX_TYPE_IDS 'SnG1'
#define AAX_PLUG_MFR_STR "SineGrand"
#define AAX_PLUG_NAME_STR "Sine Grand\nSnGd"
#define AAX_DOES_AUDIOSUITE 0
#define AAX_PLUG_CATEGORY_STR "Synth"

#define VST3_SUBCATEGORY "Instrument|Piano"

#define APP_NUM_CHANNELS 2
#define APP_N_VECTOR_WAIT 0
#define APP_MULT 1
#define APP_COPY_AUV3 0
#define APP_SIGNAL_VECTOR_SIZE 64
