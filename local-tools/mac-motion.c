/* Local motion input for Apple Silicon Macs. Only the accelerometer; no keyboard,
   microphone, camera, gyro, recordings or network access. Emits coarse filtered
   acceleration at <=50 Hz on stdout while this explicit foreground session runs. */
#include <CoreFoundation/CoreFoundation.h>
#include <IOKit/IOKitLib.h>
#include <IOKit/hid/IOHIDManager.h>
#include <stdio.h>
#include <stdint.h>
#include <string.h>
#include <signal.h>
#include <math.h>
#include <time.h>

static volatile sig_atomic_t stopped;
static int reports;
static double last, filt[3];
static void *selected_sender;
static void on_signal(int s){(void)s;stopped=1;}
static double now_s(void){struct timespec t;clock_gettime(CLOCK_MONOTONIC,&t);return t.tv_sec+t.tv_nsec/1e9;}
static void report(void* ctx,IOReturn rc,void* sender,IOHIDReportType type,uint32_t id,uint8_t* bytes,CFIndex n){
 (void)ctx;(void)type;(void)id;
 if(rc || n<18 || stopped) return;
 int32_t raw[3];memcpy(raw,bytes+6,sizeof(raw));
 double v[3]={raw[0]/65536.0,raw[1]/65536.0,raw[2]/65536.0};
 double magnitude=hypot(hypot(v[0],v[1]),v[2]),t=now_s();
 /* Some matching Mac HID endpoints return empty/zero samples during startup.
    A stationary Mac must measure gravity. Never forward missing readings. */
 if(!isfinite(magnitude)||magnitude<0.30||magnitude>5.0)return;
 if(selected_sender && sender!=selected_sender && t-last<0.55)return;
 if(!selected_sender || sender!=selected_sender){
  if(magnitude<0.60||magnitude>1.40)return;
  selected_sender=sender;
 }
 double dt=last?t-last:0.02;
 if(last && dt<0.018) return;
 /* Low-pass before handing off, to avoid exposing high-frequency vibration data. */
 double a=last?1-exp(-2*3.14159265*7*fmin(dt,0.1)):1;
 for(int i=0;i<3;i++)filt[i]+=a*(v[i]-filt[i]);
 last=t;reports++;
 /* Laptop base coordinates -> upright screen acceleration; round to 0.025 g. */
 double x=round(filt[0]*40)/40*9.81;
 double y=round(-filt[2]*40)/40*9.81;
 double z=round(filt[1]*40)/40*9.81;
 printf("{\"x\":%.3f,\"y\":%.3f,\"z\":%.3f}\n",x,y,z);
 fflush(stdout);
}
static IOReturn set_int(io_service_t drv,CFStringRef key,int val){
 CFNumberRef n=CFNumberCreate(NULL,kCFNumberIntType,&val);
 IOReturn rc=IORegistryEntrySetCFProperty(drv,key,n);
 CFRelease(n);return rc;
}
int main(void){
 signal(SIGTERM,on_signal);signal(SIGINT,on_signal);signal(SIGHUP,on_signal);signal(SIGPIPE,on_signal);
 io_iterator_t it=0;io_service_t drv=0,s=0;
 if(IOServiceGetMatchingServices(kIOMainPortDefault,IOServiceMatching("AppleSPUHIDDriver"),&it))return 2;
 while((s=IOIteratorNext(it))){
  CFTypeRef name=IORegistryEntryCreateCFProperty(s,CFSTR("Product"),NULL,0);
  int match=name&&CFEqual(name,CFSTR("accel"));if(name)CFRelease(name);
  if(match){drv=s;break;}IOObjectRelease(s);
 }
 IOObjectRelease(it);if(!drv)return 2;
 CFTypeRef old=IORegistryEntryCreateCFProperty(drv,CFSTR("ReportInterval"),NULL,0);
 int old_interval=0;if(old&&CFGetTypeID(old)==CFNumberGetTypeID())CFNumberGetValue(old,kCFNumberIntType,&old_interval);
 if(old)CFRelease(old);
 /* If another app is using this sensor, leave its settings alone. */
 int changed=old_interval==0;
 if(changed){
  if(set_int(drv,CFSTR("ReportInterval"),20000)||set_int(drv,CFSTR("SensorPropertyReportingState"),1)){
   set_int(drv,CFSTR("SensorPropertyReportingState"),0);set_int(drv,CFSTR("ReportInterval"),old_interval);IOObjectRelease(drv);return 3;
  }
 }
 IOHIDManagerRef m=IOHIDManagerCreate(NULL,0);int page=0xff00,usage=3;
 CFNumberRef p=CFNumberCreate(NULL,kCFNumberIntType,&page),u=CFNumberCreate(NULL,kCFNumberIntType,&usage);
 const void* keys[]={CFSTR("PrimaryUsagePage"),CFSTR("PrimaryUsage")},*vals[]={p,u};
 CFDictionaryRef match=CFDictionaryCreate(NULL,keys,vals,2,&kCFTypeDictionaryKeyCallBacks,&kCFTypeDictionaryValueCallBacks);
 IOHIDManagerSetDeviceMatching(m,match);CFSetRef devices=IOHIDManagerCopyDevices(m);
 CFIndex count=devices?CFSetGetCount(devices):0;
 const void* arr[16];uint8_t buffers[16][64]={{0}};IOHIDDeviceRef opened[16]={0};
 if(count>0&&count<=16){CFSetGetValues(devices,arr);for(int i=0;i<count;i++){
  IOHIDDeviceRef dev=(IOHIDDeviceRef)arr[i];if(IOHIDDeviceOpen(dev,0))continue;
  opened[i]=dev;IOHIDDeviceRegisterInputReportCallback(dev,buffers[i],64,report,NULL);
  IOHIDDeviceScheduleWithRunLoop(dev,CFRunLoopGetCurrent(),kCFRunLoopDefaultMode);
 }}
 double start=now_s();
 while(!stopped&&((!reports&&now_s()-start<7.0)||(reports&&now_s()-last<2.5)))CFRunLoopRunInMode(kCFRunLoopDefaultMode,0.2,false);
 for(int i=0;i<count&&i<16;i++)if(opened[i]){
  IOHIDDeviceUnscheduleFromRunLoop(opened[i],CFRunLoopGetCurrent(),kCFRunLoopDefaultMode);
  IOHIDDeviceClose(opened[i],0);
 }
 if(devices)CFRelease(devices);CFRelease(match);CFRelease(p);CFRelease(u);CFRelease(m);
 if(changed){set_int(drv,CFSTR("SensorPropertyReportingState"),0);set_int(drv,CFSTR("ReportInterval"),old_interval);}
 IOObjectRelease(drv);
 return reports?0:4;
}
