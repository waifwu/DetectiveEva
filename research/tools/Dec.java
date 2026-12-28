import ghidra.app.script.GhidraScript;
import ghidra.app.decompiler.*;
import ghidra.program.model.address.*;
import ghidra.program.model.listing.*;
import ghidra.program.model.lang.*;
import ghidra.app.cmd.disassemble.*;
import ghidra.app.cmd.function.*;
import java.math.BigInteger;
import java.util.*;
import java.io.*;
public class Dec extends GhidraScript {
  public void run() throws Exception {
    String[] a=getScriptArgs(); String out=a[0]; long gp=Long.parseLong(a[1],16); int depth=Integer.parseInt(a[2]);
    Register g=currentProgram.getRegister("gp");
    currentProgram.getProgramContext().setValue(g,currentProgram.getMinAddress(),currentProgram.getMaxAddress(),BigInteger.valueOf(gp));
    LinkedHashMap<Long,Integer> q=new LinkedHashMap<>(); ArrayDeque<Long> dq=new ArrayDeque<>();
    for(int i=3;i<a.length;i++){long v=Long.parseLong(a[i],16); q.put(v,0); dq.add(v);}
    List<Function> fs=new ArrayList<>();
    while(!dq.isEmpty()){
      long v=dq.poll(); int d=q.get(v); Address ad=toAddr(v);
      disassemble(ad); Function f=getFunctionAt(ad);
      if(f==null){ new CreateFunctionCmd(ad).applyTo(currentProgram); f=getFunctionAt(ad);} 
      if(f==null){println("no func "+ad);continue;}
      fs.add(f);
      if(d<depth) for(Instruction in: currentProgram.getListing().getInstructions(f.getBody(),true)) if(in.getFlowType().isCall()) for(Address c: in.getFlows()){ long x=c.getOffset(); if(!q.containsKey(x)){q.put(x,d+1);dq.add(x);} }
    }
    DecompInterface di=new DecompInterface(); di.openProgram(currentProgram);
    PrintWriter w=new PrintWriter(new FileWriter(out));
    for(Function f:fs){ DecompileResults r=di.decompileFunction(f,30,monitor);
      w.println("//==== "+f.getEntryPoint()+" depth "+q.get(f.getEntryPoint().getOffset()));
      w.println(r.getDecompiledFunction()==null?("// failed "+r.getErrorMessage()):r.getDecompiledFunction().getC()); }
    w.close(); println("functions "+fs.size());
  }
}
