import ModelIO
import Foundation
let a=CommandLine.arguments; let as_=MDLAsset(url:URL(fileURLWithPath:a[1])); as_.loadTextures()
print("up",as_.upAxis,"bb",as_.boundingBox)
var out=Data(); var P:[Float]=[],U:[Float]=[],I:[UInt32]=[]
for m in as_.childObjects(of:MDLMesh.self) as! [MDLMesh]{ let T=MDLTransform.globalTransform(with:m,atTime:0); let base=UInt32(P.count/3)
 let p=m.vertexAttributeData(forAttributeNamed:MDLVertexAttributePosition,as:.float3)!, u=m.vertexAttributeData(forAttributeNamed:MDLVertexAttributeTextureCoordinate,as:.float2)!
 for i in 0..<m.vertexCount{let q=p.dataStart.advanced(by:i*p.stride).assumingMemoryBound(to:Float.self);let v=T*SIMD4<Float>(q[0],q[1],q[2],1);P+=[v.x,v.y,v.z];let w=u.dataStart.advanced(by:i*u.stride).assumingMemoryBound(to:Float.self);U+=[w[0],w[1]]}
 for s in m.submeshes as! [MDLSubmesh]{ let b=s.indexBuffer(asIndexType:.uInt32).map().bytes.assumingMemoryBound(to:UInt32.self); print("sub",s.geometryType.rawValue,s.indexCount); for i in 0..<s.indexCount{I.append(b[i]+base)} } }
func w<T>(_ x:[T],_ n:String){ x.withUnsafeBytes{try! Data($0).write(to:URL(fileURLWithPath:a[2]+"/"+n))} }
w(P,"p.f32");w(U,"u.f32");w(I,"i.u32");print("v",P.count/3,"t",I.count/3)
